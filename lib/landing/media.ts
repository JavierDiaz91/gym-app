
import "server-only";

import { sql } from "@/lib/db";

import {
  LANDING_MEDIA_SLOTS,
  LANDING_MEDIA_PREFIX,
  LANDING_MEDIA_MAX_BYTES,
  type LandingMediaAsset,
  type LandingMediaConfig,
  type LandingMediaKey,
} from "./media-config";

import {
  assertLandingDatabaseAuthorized,
  isLandingBlobUrlAuthorized,
} from "./environment";

export function isValidAsset(
  value: unknown,
  key: LandingMediaKey
): value is LandingMediaAsset {
  if (!value || typeof value !== "object") {
    return false;
  }

  const asset = value as Partial<LandingMediaAsset>;

  if (
    typeof asset.url !== "string" ||
    typeof asset.pathname !== "string" ||
    typeof asset.contentType !== "string" ||
    typeof asset.size !== "number" ||
    typeof asset.updatedAt !== "string"
  ) {
    return false;
  }

  if (
    !Number.isInteger(asset.size) ||
    asset.size <= 0 ||
    asset.size > LANDING_MEDIA_MAX_BYTES ||
    !Number.isFinite(Date.parse(asset.updatedAt))
  ) {
    return false;
  }

  if (
    !["image/jpeg", "image/png", "image/webp"]
      .includes(asset.contentType)
  ) {
    return false;
  }

  if (
    !asset.pathname.startsWith(
      `${LANDING_MEDIA_PREFIX}${key}/`
    )
  ) {
    return false;
  }

  // Validar el dominio exacto de Blob según el entorno.
  if (!isLandingBlobUrlAuthorized(asset.url)) {
    return false;
  }

  try {
    const url = new URL(asset.url);

    return url.pathname === `/${asset.pathname}`;
  } catch {
    return false;
  }
}

export function normalizeLandingMedia(
  value: unknown
): LandingMediaConfig {
  const result: LandingMediaConfig = {};

  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value)
  ) {
    return result;
  }

  const source = value as Record<string, unknown>;

  for (const slot of LANDING_MEDIA_SLOTS) {
    const asset = source[slot.key];

    if (isValidAsset(asset, slot.key)) {
      result[slot.key] = asset;
    }
  }

  return result;
}

export async function getLandingMediaConfig():
  Promise<LandingMediaConfig> {

  // Bloquear consultas comerciales hacia una base
  // que no corresponda al entorno autorizado.
  assertLandingDatabaseAuthorized();

  const [row] = await sql`
    SELECT landing_media
    FROM public.saas_settings
    WHERE id = 1
    LIMIT 1
  `;

  if (!row) {
    throw new Error(
      "No existe la configuración comercial de Kivra."
    );
  }

  return normalizeLandingMedia(row.landing_media);
}

export async function getPublicLandingMedia():
  Promise<LandingMediaConfig> {
  try {
    return await getLandingMediaConfig();
  } catch {
    console.error(
      "No se pudo recuperar el contenido comercial de Kivra."
    );

    return {};
  }
}

export function resolveLandingImage(
  config: LandingMediaConfig,
  key: LandingMediaKey
): string | null {
  const slot = LANDING_MEDIA_SLOTS.find(
    (item) => item.key === key
  );

  return config[key]?.url ?? slot?.fallback ?? null;
}
