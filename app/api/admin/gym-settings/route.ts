import { NextResponse } from "next/server";
import { getSession } from "@/app/actions";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

async function getAuthorizedGymId(): Promise<number | null> {
  const session = await getSession();

  if (
    !session ||
    session.role !== "admin" ||
    session.gymId == null ||
    !Number.isSafeInteger(session.gymId) ||
    session.gymId <= 0
  ) {
    return null;
  }

  const [gym] = await sql`
    SELECT id
    FROM public.gyms
    WHERE id = ${session.gymId}
      AND status = 'active'
  `;

  return gym ? session.gymId : null;
}

function response(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
    },
  });
}

// Cargar información general del gimnasio.
export async function GET() {
  try {
    const gymId = await getAuthorizedGymId();

    if (gymId === null) {
      return response(
        { success: false, error: "Acceso denegado." },
        403
      );
    }

    const [gym] = await sql`
      SELECT
        id,
        name,
        phone,
        address,
        email
      FROM public.gyms
      WHERE id = ${gymId}
        AND status = 'active'
    `;

    if (!gym) {
      return response(
        {
          success: false,
          error: "Gimnasio no disponible.",
        },
        404
      );
    }

    return response({
      success: true,
      data: gym,
    });
  } catch (error) {
    console.error("[gym-settings][GET]", error);

    return response(
      {
        success: false,
        error: "No se pudo cargar la información del gimnasio.",
      },
      500
    );
  }
}

// Actualizar información general del gimnasio.
export async function PUT(request: Request) {
  try {
    const gymId = await getAuthorizedGymId();

    if (gymId === null) {
      return response(
        { success: false, error: "Acceso denegado." },
        403
      );
    }

    // Protección contra solicitudes de otros orígenes.
    const origin = request.headers.get("origin");

    if (origin !== new URL(request.url).origin) {
      return response(
        { success: false, error: "Origen inválido." },
        403
      );
    }

    const body = await request.json().catch(() => null);

    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body) ||
      typeof body.name !== "string" ||
      typeof body.phone !== "string" ||
      typeof body.address !== "string" ||
      typeof body.email !== "string"
    ) {
      return response(
        { success: false, error: "Datos inválidos." },
        400
      );
    }

    const name = body.name.trim();
    const phone = body.phone.trim();
    const address = body.address.trim();
    const email = body.email.trim().toLowerCase();

    if (!name || name.length > 150) {
      return response(
        {
          success: false,
          error: "El nombre debe tener entre 1 y 150 caracteres.",
        },
        400
      );
    }

    if (phone.length > 50) {
      return response(
        {
          success: false,
          error: "El teléfono no puede superar los 50 caracteres.",
        },
        400
      );
    }

    if (address.length > 500) {
      return response(
        {
          success: false,
          error: "La dirección no puede superar los 500 caracteres.",
        },
        400
      );
    }

    if (
      email.length > 255 ||
      (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    ) {
      return response(
        {
          success: false,
          error: "Ingresá un correo electrónico válido.",
        },
        400
      );
    }

    const [updatedGym] = await sql`
      UPDATE public.gyms
      SET
        name = ${name},
        phone = ${phone || null},
        address = ${address || null},
        email = ${email || null},
        updated_at = NOW()
      WHERE id = ${gymId}
        AND status = 'active'
      RETURNING
        id,
        name,
        phone,
        address,
        email
    `;

    if (!updatedGym) {
      return response(
        {
          success: false,
          error: "Gimnasio no disponible.",
        },
        404
      );
    }

    return response({
      success: true,
      message: "Información general actualizada correctamente.",
      data: updatedGym,
    });
  } catch (error) {
    console.error("[gym-settings][PUT]", error);

    return response(
      {
        success: false,
        error: "No se pudo guardar la información del gimnasio.",
      },
      500
    );
  }
}