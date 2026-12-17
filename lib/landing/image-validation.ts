import "server-only";

import sharp from "sharp";

import {
  LANDING_MEDIA_MAX_BYTES,
} from "./media-config";

const MAX_DIMENSION = 4096;
const MAX_PIXELS = 16_000_000;

const ALLOWED_FORMATS = new Map([
  ["image/jpeg", "jpeg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
]);

export async function prepareLandingImage(file: File) {
  if (!(file instanceof File)) {
    throw new Error("Seleccioná una imagen.");
  }

  const expectedFormat = ALLOWED_FORMATS.get(file.type);

  if (!expectedFormat) {
    throw new Error("Usá imágenes JPG, PNG o WebP.");
  }

  if (
    file.size <= 0 ||
    file.size > LANDING_MEDIA_MAX_BYTES
  ) {
    throw new Error(
      "La imagen debe pesar como máximo 2 MB."
    );
  }

  const input = Buffer.from(await file.arrayBuffer());

  const image = sharp(input, {
    failOn: "warning",
    limitInputPixels: MAX_PIXELS,
  });

  const metadata = await image.metadata();

  if (metadata.format !== expectedFormat) {
    throw new Error(
      "El contenido no corresponde al formato indicado."
    );
  }

  if (
    !metadata.width ||
    !metadata.height ||
    metadata.width > MAX_DIMENSION ||
    metadata.height > MAX_DIMENSION
  ) {
    throw new Error(
      "Las dimensiones de la imagen no son válidas."
    );
  }

  if ((metadata.pages ?? 1) > 1) {
    throw new Error(
      "No se permiten imágenes animadas."
    );
  }

  const { data, info } = await image
    .rotate()
    .resize({
      width: 1920,
      height: 1920,
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp({
      quality: 90,
      effort: 4,
    })
    .toBuffer({
      resolveWithObject: true,
    });

  if (data.length > LANDING_MEDIA_MAX_BYTES) {
    throw new Error(
      "La imagen procesada supera el tamaño permitido."
    );
  }

  return {
    data,
    width: info.width,
    height: info.height,
    size: data.length,
    contentType: "image/webp" as const,
    extension: "webp" as const,
  };
}