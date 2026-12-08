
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

function validateGymId(gymId: number): void {
  if (!Number.isSafeInteger(gymId) || gymId <= 0) {
    throw new Error("Identificador de gimnasio invalido.");
  }
}

function getAAD(gymId: number, kind: TokenKind): Buffer {
  validateGymId(gymId);

  return Buffer.from(`kivra-mp-v1:${gymId}:${kind}`);
}

function getPkceAAD(
  gymId: number,
  stateHash: string
): Buffer {
  validateGymId(gymId);

  if (!/^[a-f0-9]{64}$/.test(stateHash)) {
    throw new Error("Hash de estado OAuth invalido.");
  }

  return Buffer.from(
    `kivra-mp-pkce-v1:${gymId}:${stateHash}`
  );
}

function encryptValue(
  value: string,
  aad: Buffer
): string {
  if (!value || !value.trim()) {
    throw new Error("Credencial invalida.");
  }

  const iv = randomBytes(12);

  const cipher = createCipheriv(
    "aes-256-gcm",
    getEncryptionKey(),
    iv
  );

  cipher.setAAD(aad);

  const encrypted = Buffer.concat([
    cipher.update(value, "utf8"),
    cipher.final(),
  ]);

  return [
    "v1",
    iv.toString("hex"),
    cipher.getAuthTag().toString("hex"),
    encrypted.toString("hex"),
  ].join(":");
}

function decryptValue(
  value: string,
  aad: Buffer
): string {
  const [version, iv, tag, data, ...rest] =
    value.split(":");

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

  decipher.setAAD(aad);
  decipher.setAuthTag(Buffer.from(tag, "hex"));

  return Buffer.concat([
    decipher.update(Buffer.from(data, "hex")),
    decipher.final(),
  ]).toString("utf8");
}

export function encryptMercadoPagoToken(
  token: string,
  gymId: number,
  kind: TokenKind
): string {
  if (!token || !token.trim()) {
    throw new Error("Token de Mercado Pago invalido.");
  }

  return encryptValue(token, getAAD(gymId, kind));
}

export function decryptMercadoPagoToken(
  value: string,
  gymId: number,
  kind: TokenKind
): string {
  return decryptValue(value, getAAD(gymId, kind));
}

export function encryptMercadoPagoPkceVerifier(
  verifier: string,
  gymId: number,
  stateHash: string
): string {
  if (!/^[A-Za-z0-9_-]{43}$/.test(verifier)) {
    throw new Error("Verificador PKCE invalido.");
  }

  return encryptValue(
    verifier,
    getPkceAAD(gymId, stateHash)
  );
}

export function decryptMercadoPagoPkceVerifier(
  value: string,
  gymId: number,
  stateHash: string
): string {
  const verifier = decryptValue(
    value,
    getPkceAAD(gymId, stateHash)
  );

  if (!/^[A-Za-z0-9_-]{43}$/.test(verifier)) {
    throw new Error("Verificador PKCE invalido.");
  }

  return verifier;
}
