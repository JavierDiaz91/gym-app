import "server-only";

import {
  createHmac,
  timingSafeEqual,
} from "node:crypto";

// ======================================================
// Signature validation configuration
// ======================================================

const MAX_SIGNATURE_AGE_MS = 10 * 60 * 1000;

interface SaaSWebhookSignatureInput {
  signature: string | null;
  requestId: string | null;
  dataId: string;
  secret: string;
}

// ======================================================
// Validate Mercado Pago webhook signature
// ======================================================

export function validateSaaSMPWebhookSignature(
  input: SaaSWebhookSignatureInput
): boolean {
  const {
    signature,
    requestId,
    dataId,
    secret,
  } = input;

  if (
    !signature ||
    !requestId ||
    !dataId ||
    !secret
  ) {
    return false;
  }

  if (
    signature.length > 512 ||
    !/^[a-zA-Z0-9_-]{1,128}$/.test(requestId) ||
    !/^[a-zA-Z0-9]{1,100}$/.test(dataId)
  ) {
    return false;
  }

  let timestamp: string | undefined;
  let receivedHash: string | undefined;

  // ====================================================
  // Extract signature components
  // Reject duplicated or malformed fields
  // ====================================================

  for (const part of signature.split(",")) {
    const match = part
      .trim()
      .match(/^(ts|v1)=([a-zA-Z0-9]+)$/);

    if (!match) {
      return false;
    }

    const [, key, value] = match;

    if (key === "ts") {
      if (timestamp !== undefined) {
        return false;
      }

      timestamp = value;
    }

    if (key === "v1") {
      if (receivedHash !== undefined) {
        return false;
      }

      receivedHash = value;
    }
  }

  if (
    !timestamp ||
    !receivedHash ||
    !/^(?:[0-9]{10}|[0-9]{13})$/.test(timestamp) ||
    !/^[a-fA-F0-9]{64}$/.test(receivedHash)
  ) {
    return false;
  }

  // ====================================================
  // Validate timestamp
  // Support seconds and milliseconds
  // ====================================================

  const numericTimestamp = Number(timestamp);

  const timestampMs =
    timestamp.length === 10
      ? numericTimestamp * 1000
      : numericTimestamp;

  if (
    !Number.isSafeInteger(timestampMs) ||
    Math.abs(Date.now() - timestampMs) >
      MAX_SIGNATURE_AGE_MS
  ) {
    return false;
  }

  // ====================================================
  // Build official signature manifest
  // ====================================================

  const manifest =
    `id:${dataId.toLowerCase()};` +
    `request-id:${requestId};` +
    `ts:${timestamp};`;

  // ====================================================
  // Calculate HMAC-SHA256
  // ====================================================

  const expectedHash = createHmac(
    "sha256",
    secret
  )
    .update(manifest, "utf8")
    .digest();

  const providedHash = Buffer.from(
    receivedHash,
    "hex"
  );

  // ====================================================
  // Constant-time comparison
  // ====================================================

  return (
    expectedHash.length === providedHash.length &&
    timingSafeEqual(
      expectedHash,
      providedHash
    )
  );
}