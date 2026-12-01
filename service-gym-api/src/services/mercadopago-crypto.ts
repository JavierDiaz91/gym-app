
import { Buffer } from "node:buffer";
import {
  randomBytes,
  createCipheriv,
  createDecipheriv,
} from "node:crypto";

type TokenKind = "access_token" | "refresh_token";

function getEncryptionKey(): Buffer {
  const value = process.env.MP_TOKEN_ENCRYPTION_KEY;

  if (!value || !/^[a-fA-F0-9]{64}$/.test(value)) {
    throw new Error(
      "MP_TOKEN_ENCRYPTION_KEY debe contener 64 caracteres hexadecimales."
    );
  }

  return Buffer.from(value, "hex");
}

function getAAD(gymId: number, kind: TokenKind): Buffer {
  if (!Number.isSafeInteger(gymId) || gymId <= 0) {
    throw new Error("Identificador de gimnasio invalido.");
  }

  return Buffer.from(`kivra-mp-v1:${gymId}:${kind}`);
}

export function encryptMercadoPagoToken(
  token: string,
  gymId: number,
  kind: TokenKind
): string {
  if (!token || !token.trim()) {
    throw new Error("Token de Mercado Pago invalido.");
  }

  const iv = randomBytes(12);

  const cipher = createCipheriv(
    "aes-256-gcm",
    getEncryptionKey(),
    iv
  );

  cipher.setAAD(getAAD(gymId, kind));

  const encrypted = Buffer.concat([
    cipher.update(token, "utf8"),
    cipher.final(),
  ]);

  return [
    "v1",
    iv.toString("hex"),
    cipher.getAuthTag().toString("hex"),
    encrypted.toString("hex"),
  ].join(":");
}

export function decryptMercadoPagoToken(
  value: string,
  gymId: number,
  kind: TokenKind
): string {
  const [version, iv, tag, data, ...rest] = value.split(":");

  if (
    version !== "v1" ||
    rest.length > 0 ||
    !/^[a-f0-9]{24}$/.test(iv || "") ||
    !/^[a-f0-9]{32}$/.test(tag || "") ||
    !/^(?:[a-f0-9]{2})+$/.test(data || "")
  ) {
    throw new Error("Credencial cifrada invalida.");
  }

  const decipher = createDecipheriv(
    "aes-256-gcm",
    getEncryptionKey(),
    Buffer.from(iv, "hex")
  );

  decipher.setAAD(getAAD(gymId, kind));
  decipher.setAuthTag(Buffer.from(tag, "hex"));

  return Buffer.concat([
    decipher.update(Buffer.from(data, "hex")),
    decipher.final(),
  ]).toString("utf8");
}
