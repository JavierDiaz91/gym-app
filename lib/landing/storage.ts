
import "server-only";

import { del, list, put } from "@vercel/blob";

import {
  LANDING_MEDIA_PREFIX,
  type LandingMediaKey,
  type LandingMediaAsset,
} from "./media-config";

import { prepareLandingImage } from "./image-validation";

import {
  getLandingEnvironment,
  areLandingMediaWritesEnabled,
  isLandingBlobUrlAuthorized,
} from "./environment";

import { isValidAsset } from "./media";

function getStorageToken(): string {
  const environment = getLandingEnvironment();

  const token =
    environment === "production"
      ? process.env.BLOB_READ_WRITE_TOKEN
      : process.env.BLOB_DEV_READ_WRITE_TOKEN;

  if (!token?.trim()) {
    throw new Error(
      "El almacenamiento comercial no está configurado."
    );
  }

  return token.trim();
}

async function assertStorageAuthorized(
  token: string
): Promise<void> {
  const result = await list({
    token,
    limit: 1,
  });

  if (result.blobs.length === 0) {
    throw new Error(
      "No se pudo verificar la identidad del almacenamiento comercial."
    );
  }

  for (const blob of result.blobs) {
    if (!isLandingBlobUrlAuthorized(blob.url)) {
      throw new Error(
        "El almacenamiento comercial no corresponde al entorno autorizado."
      );
    }
  }
}

export async function uploadLandingImage(
  key: LandingMediaKey,
  file: File
): Promise<LandingMediaAsset> {
  if (!areLandingMediaWritesEnabled()) {
    throw new Error(
      "Las escrituras comerciales no están autorizadas."
    );
  }

  const token = getStorageToken();

  const image = await prepareLandingImage(file);

  await assertStorageAuthorized(token);

  const pathname =
    `${LANDING_MEDIA_PREFIX}${key}/` +
    `${crypto.randomUUID()}.${image.extension}`;

  const blob = await put(pathname, image.data, {
    access: "public",
    token,
    contentType: image.contentType,
    addRandomSuffix: false,
    allowOverwrite: false,
  });

  const asset: LandingMediaAsset = {
    url: blob.url,
    pathname: blob.pathname,
    contentType: image.contentType,
    size: image.size,
    updatedAt: new Date().toISOString(),
  };

  if (
    blob.pathname !== pathname ||
    !isValidAsset(asset, key)
  ) {
    console.error(
      "[landing-media] Resultado de almacenamiento inesperado.",
      {
        slot: key,
        expectedPathname: pathname,
      }
    );

    throw new Error(
      "La imagen publicada no cumple las condiciones del almacenamiento autorizado."
    );
  }

  return asset;
}

/**
 * Elimina exclusivamente una imagen recién creada
 * cuya persistencia SQL fue rechazada de forma confirmada.
 *
 * No utilizar para restauraciones, reemplazos de imágenes
 * anteriores ni resultados SQL inciertos.
 */
export async function deleteUncommittedLandingImage(
  key: LandingMediaKey,
  asset: LandingMediaAsset
): Promise<void> {
  if (!areLandingMediaWritesEnabled()) {
    throw new Error(
      "La compensación comercial no está autorizada."
    );
  }

  if (!isValidAsset(asset, key)) {
    throw new Error(
      "La imagen no cumple las condiciones de eliminación segura."
    );
  }

  const expectedPrefix =
    `${LANDING_MEDIA_PREFIX}${key}/`;

  if (!asset.pathname.startsWith(expectedPrefix)) {
    throw new Error(
      "La ruta de la imagen no está autorizada."
    );
  }

  const filename = asset.pathname.slice(
    expectedPrefix.length
  );

  const validFilename =
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.webp$/i;

  if (!validFilename.test(filename)) {
    throw new Error(
      "El identificador de la imagen no es válido."
    );
  }

  if (
    !isLandingBlobUrlAuthorized(asset.url) ||
    new URL(asset.url).pathname !== `/${asset.pathname}`
  ) {
    throw new Error(
      "El destino de eliminación no está autorizado."
    );
  }

  const token = getStorageToken();

  await assertStorageAuthorized(token);

  await del(asset.url, {
    token,
  });
}
