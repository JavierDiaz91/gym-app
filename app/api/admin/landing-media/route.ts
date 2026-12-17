import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";

import { getSession } from "@/app/actions";
import { sql } from "@/lib/db";

import {
  isLandingMediaKey,
  LANDING_MEDIA_MAX_BYTES,
  type LandingMediaKey,
  type LandingMediaAsset,
} from "@/lib/landing/media-config";

import {
  getLandingMediaConfig,
} from "@/lib/landing/media";

import {
  uploadLandingImage,
  deleteUncommittedLandingImage,
} from "@/lib/landing/storage";

import {
  assertLandingDatabaseAuthorized,
  areLandingMediaWritesEnabled,
} from "@/lib/landing/environment";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_REQUEST_BYTES =
  LANDING_MEDIA_MAX_BYTES + 64 * 1024;

function isValidExpectedPathname(
  key: LandingMediaKey,
  value: unknown
): value is string {
  if (typeof value !== "string") {
    return false;
  }

  const prefix = `kivra-landing/${key}/`;

  if (!value.startsWith(prefix)) {
    return false;
  }

  const filename = value.slice(prefix.length);

  return /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.webp$/i.test(
    filename
  );
}

function response(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

async function requireSuperadmin() {
  assertLandingDatabaseAuthorized();

  const session = await getSession();

  if (
    !session ||
    session.role !== "superadmin" ||
    session.gymId !== null
  ) {
    return null;
  }

  return session;
}

function isSameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");

  if (!origin) {
    return false;
  }

  try {
    return (
      new URL(origin).origin === request.nextUrl.origin
    );
  } catch {
    return false;
  }
}

function writesEnabled(): boolean {
  return areLandingMediaWritesEnabled();
}

/**
 * Persiste la configuración comercial y su auditoría
 * mediante una única sentencia SQL atómica.
 */
async function persistLandingMedia(
  actorId: number,
  sessionVersion: number,
  key: LandingMediaKey,
  asset: LandingMediaAsset | null,
  expectedPathname: string | null
): Promise<boolean> {
  assertLandingDatabaseAuthorized();

  if (!areLandingMediaWritesEnabled()) {
    throw new Error(
      "Las escrituras comerciales no están autorizadas."
    );
  }

  const action = asset
    ? "landing_media_published"
    : "landing_media_restored";

  const details = JSON.stringify({
    slot: key,
    asset,
  });

  const assetJson = JSON.stringify(asset);

  const rows = await sql`
    WITH authorized AS (
      SELECT id
      FROM public.users
      WHERE id = ${actorId}
        AND role = 'superadmin'
        AND gym_id IS NULL
        AND session_version = ${sessionVersion}
      FOR SHARE
    ),
    updated AS (
      UPDATE public.saas_settings AS settings
      SET landing_media = CASE
        WHEN ${asset === null}::boolean
          THEN settings.landing_media - ${key}::text
        ELSE jsonb_set(
          settings.landing_media,
          ARRAY[${key}::text],
          ${assetJson}::jsonb,
          true
        )
      END,
      updated_at = NOW()
      FROM authorized
      WHERE settings.id = 1
        AND (
          settings.landing_media -> ${key}::text ->> 'pathname'
        ) IS NOT DISTINCT FROM ${expectedPathname}::text
      RETURNING settings.id
    )
    INSERT INTO public.saas_audit_log (
      actor_user_id,
      action,
      entity_type,
      entity_id,
      gym_id,
      details
    )
    SELECT
      authorized.id,
      ${action},
      'landing_media',
      ${key},
      NULL,
      ${details}::jsonb
    FROM updated
    CROSS JOIN authorized
    RETURNING id
  `;

  if (rows.length === 0) {
    return false;
  }

  if (rows.length !== 1) {
    throw new Error(
      "Resultado inesperado de persistencia comercial."
    );
  }

  return true;
}

/**
 * Verifica una publicación cuyo resultado SQL
 * no pudo confirmarse inicialmente.
 *
 * La ausencia de registros no autoriza la eliminación
 * del archivo, porque el resultado puede ser incierto.
 */
async function verifyLandingMediaPublication(
  key: LandingMediaKey,
  asset: LandingMediaAsset
): Promise<"published" | "superseded" | "unknown"> {
  try {
    assertLandingDatabaseAuthorized();

    const rows = await sql`
      SELECT
        EXISTS (
          SELECT 1
          FROM public.saas_settings
          WHERE id = 1
            AND landing_media -> ${key}::text ->> 'pathname'
                = ${asset.pathname}
        ) AS active,
        EXISTS (
          SELECT 1
          FROM public.saas_audit_log
          WHERE entity_type = 'landing_media'
            AND entity_id = ${key}
            AND action = 'landing_media_published'
            AND details -> 'asset' ->> 'pathname'
                = ${asset.pathname}
        ) AS audited
    `;

    if (rows[0]?.active === true) {
      return "published";
    }

    if (rows[0]?.audited === true) {
      return "superseded";
    }

    return "unknown";
  } catch {
    return "unknown";
  }
}

/**
 * Actualiza la caché comercial sin convertir
 * una operación SQL confirmada en un error HTTP.
 *
 * Cada ruta se invalida de manera independiente.
 */
function refreshLanding(): boolean {
  let refreshed = true;

  const paths = [
    "/",
    "/admin/pagina-comercial",
  ];

  for (const path of paths) {
    try {
      revalidatePath(path);
    } catch {
      refreshed = false;

      console.warn(
        "[landing-media] Error actualizando caché.",
        { path }
      );
    }
  }

  return refreshed;
}

/**
 * Consultar configuración comercial.
 */
export async function GET() {
  try {
    const session = await requireSuperadmin();

    if (!session) {
      return response(
        { success: false, error: "No autorizado." },
        403
      );
    }

    const media = await getLandingMediaConfig();

    return response({
      success: true,
      media,
      writesEnabled: writesEnabled(),
    });
  } catch {
    console.error(
      "[landing-media] Error consultando contenido comercial."
    );

    return response(
      {
        success: false,
        error: "No se pudo recuperar la configuración.",
      },
      500
    );
  }
}

/**
 * Cargar y publicar una imagen comercial.
 */
export async function POST(request: NextRequest) {
  try {
    if (!isSameOrigin(request)) {
      return response(
        { success: false, error: "Origen no permitido." },
        403
      );
    }

    const session = await requireSuperadmin();

    if (!session) {
      return response(
        { success: false, error: "No autorizado." },
        403
      );
    }

    if (!writesEnabled()) {
      return response(
        {
          success: false,
          error: "La publicación no está habilitada.",
        },
        503
      );
    }

    const contentType =
      request.headers.get("content-type") ?? "";

    if (!contentType.startsWith("multipart/form-data;")) {
      return response(
        {
          success: false,
          error: "Formato de solicitud inválido.",
        },
        415
      );
    }

    const contentLength = Number(
      request.headers.get("content-length")
    );

    if (
      !Number.isSafeInteger(contentLength) ||
      contentLength <= 0 ||
      contentLength > MAX_REQUEST_BYTES
    ) {
      return response(
        {
          success: false,
          error: "Tamaño de solicitud no permitido.",
        },
        413
      );
    }

    const formData = await request.formData();

    const key = formData.get("slot");
    const file = formData.get("image");

    if (!isLandingMediaKey(key)) {
      return response(
        {
          success: false,
          error: "Espacio de imagen inválido.",
        },
        400
      );
    }

    if (
      !(file instanceof File) ||
      file.size <= 0 ||
      file.size > LANDING_MEDIA_MAX_BYTES
    ) {
      return response(
        {
          success: false,
          error: "Seleccioná una imagen de hasta 2 MB.",
        },
        400
      );
    }

    if (
      !["image/jpeg", "image/png", "image/webp"]
        .includes(file.type)
    ) {
      return response(
        {
          success: false,
          error: "Usá imágenes JPG, PNG o WebP.",
        },
        415
      );
    }

    const expectedReference = formData.get("expectedPathname");

    if (
      expectedReference !== "" &&
      !isValidExpectedPathname(key, expectedReference)
    ) {
      return response(
        {
          success: false,
          error: "Referencia original de imagen inválida.",
        },
        400
      );
    }

    const expectedPathname =
      expectedReference === "" ? null : expectedReference;

    // Crear un archivo nuevo con identificador único.
    const asset = await uploadLandingImage(key, file);

    let saved: boolean;

    try {
      saved = await persistLandingMedia(
        session.id,
        session.sessionVersion,
        key,
        asset,
        expectedPathname
      );
    } catch {
      // Una excepción SQL no implica necesariamente
      // que PostgreSQL haya rechazado la operación.
      const publication =
        await verifyLandingMediaPublication(key, asset);

      if (publication === "published") {
        saved = true;

        console.warn(
          "[landing-media] Publicación recuperada mediante verificación.",
          {
            slot: key,
            pathname: asset.pathname,
          }
        );
      } else if (publication === "superseded") {
        // La auditoría confirma la publicación,
        // pero la imagen ya no es la referencia activa.
        // No eliminar ni devolver una referencia obsoleta.
        console.warn(
          "[landing-media] Publicación confirmada pero reemplazada o restaurada.",
          {
            slot: key,
            pathname: asset.pathname,
          }
        );

        refreshLanding();

        return response(
          {
            success: false,
            error:
              "La configuración comercial cambió durante la publicación. Actualizá la página.",
          },
          409
        );
      } else {
        // Ante incertidumbre, conservar el archivo.
        console.error(
          "[landing-media] Persistencia incierta. Archivo conservado.",
          {
            slot: key,
            pathname: asset.pathname,
          }
        );

        return response(
          {
            success: false,
            error:
              "No se pudo confirmar la publicación. Actualizá la página antes de reintentar.",
          },
          503
        );
      }
    }

    if (!saved) {
      // PostgreSQL confirmó que no se realizó
      // la persistencia autorizada.
      // Compensar exclusivamente el archivo nuevo.
      try {
        await deleteUncommittedLandingImage(
          key,
          asset
        );

        console.info(
          "[landing-media] Compensación completada.",
          {
            slot: key,
            pathname: asset.pathname,
          }
        );
      } catch {
        console.error(
          "[landing-media] Compensación fallida. Archivo conservado o eliminación no confirmada.",
          {
            slot: key,
            pathname: asset.pathname,
          }
        );
      }

      return response(
        {
          success: false,
          error: "La configuración cambió o la publicación ya no está autorizada. Actualizá la página antes de reintentar.",
        },
        409
      );
    }

    // Desde este punto, la publicación está confirmada.
    // Nunca eliminar la imagen por un error de caché.
    const cacheRefreshed = refreshLanding();

    return response({
      success: true,
      slot: key,
      asset,
      ...(cacheRefreshed
        ? {}
        : {
            warning:
              "La imagen fue publicada, pero la actualización de caché está pendiente.",
          }),
    });
  } catch {
    console.error(
      "[landing-media] Error publicando imagen comercial."
    );

    return response(
      {
        success: false,
        error:
          "No se pudo publicar la imagen. Revisá el archivo y la configuración.",
      },
      500
    );
  }
}

/**
 * Restaurar la imagen predeterminada.
 *
 * Solo elimina la referencia de la configuración.
 * No elimina archivos históricos de Vercel Blob.
 */
export async function DELETE(request: NextRequest) {
  try {
    if (!isSameOrigin(request)) {
      return response(
        { success: false, error: "Origen no permitido." },
        403
      );
    }

    const session = await requireSuperadmin();

    if (!session) {
      return response(
        { success: false, error: "No autorizado." },
        403
      );
    }

    if (!writesEnabled()) {
      return response(
        {
          success: false,
          error: "La restauración no está habilitada.",
        },
        503
      );
    }

    const key = request.nextUrl.searchParams.get("slot");

    if (!isLandingMediaKey(key)) {
      return response(
        {
          success: false,
          error: "Espacio de imagen inválido.",
        },
        400
      );
    }

    const expectedPathname =
      request.nextUrl.searchParams.get("expectedPathname");

    if (!isValidExpectedPathname(key, expectedPathname)) {
      return response(
        {
          success: false,
          error: "Referencia original de imagen inválida.",
        },
        400
      );
    }

    const saved = await persistLandingMedia(
      session.id,
      session.sessionVersion,
      key,
      null,
      expectedPathname
    );

    if (!saved) {
      return response(
        {
          success: false,
          error: "La configuración cambió o la restauración ya no está autorizada. Actualizá la página antes de reintentar.",
        },
        409
      );
    }

    // Una restauración confirmada no debe fallar
    // por problemas posteriores de invalidación.
    const cacheRefreshed = refreshLanding();

    return response({
      success: true,
      slot: key,
      asset: null,
      ...(cacheRefreshed
        ? {}
        : {
            warning:
              "La imagen fue restaurada, pero la actualización de caché está pendiente.",
          }),
    });
  } catch {
    console.error(
      "[landing-media] Error restaurando imagen comercial."
    );

    return response(
      {
        success: false,
        error: "No se pudo confirmar la restauración. Actualizá la página antes de reintentar.",
      },
      500
    );
  }
}
