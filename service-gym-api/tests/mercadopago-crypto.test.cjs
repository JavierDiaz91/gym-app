const test = require("node:test");
const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");

const {
  encryptMercadoPagoToken,
  decryptMercadoPagoToken,
  encryptMercadoPagoPkceVerifier,
  decryptMercadoPagoPkceVerifier,
} = require("../dist/services/mercadopago-crypto.js");

const GYM_ID = 7;
const TOKEN = "TOKEN-FICTICIO-KIVRA-2026";

test.beforeEach(() => {
  process.env.MP_TOKEN_ENCRYPTION_KEY =
    randomBytes(32).toString("hex");
});

test.afterEach(() => {
  delete process.env.MP_TOKEN_ENCRYPTION_KEY;
});

test("encrypts credentials without exposing plaintext", () => {
  const encrypted = encryptMercadoPagoToken(
    TOKEN, GYM_ID, "access_token"
  );

  assert.notEqual(encrypted, TOKEN);
  assert.ok(!encrypted.includes(TOKEN));
  assert.ok(encrypted.startsWith("v1:"));
});

test("decrypts the original credential", () => {
  const encrypted = encryptMercadoPagoToken(
    TOKEN, GYM_ID, "access_token"
  );

  assert.equal(
    decryptMercadoPagoToken(
      encrypted, GYM_ID, "access_token"
    ),
    TOKEN
  );
});

test("rejects credentials from another gym", () => {
  const encrypted = encryptMercadoPagoToken(
    TOKEN, GYM_ID, "access_token"
  );

  assert.throws(() =>
    decryptMercadoPagoToken(
      encrypted, 5, "access_token"
    )
  );
});

test("rejects tampered credentials", () => {
  const encrypted = encryptMercadoPagoToken(
    TOKEN, GYM_ID, "access_token"
  );

  const tampered =
    encrypted.slice(0, -1) +
    (encrypted.endsWith("0") ? "1" : "0");

  assert.throws(() =>
    decryptMercadoPagoToken(
      tampered, GYM_ID, "access_token"
    )
  );
});

test("prevents mixing access and refresh tokens", () => {
  const encrypted = encryptMercadoPagoToken(
    TOKEN, GYM_ID, "access_token"
  );

  assert.throws(() =>
    decryptMercadoPagoToken(
      encrypted, GYM_ID, "refresh_token"
    )
  );
});

test("generates a different ciphertext for each encryption", () => {
  const first = encryptMercadoPagoToken(
    TOKEN, GYM_ID, "access_token"
  );

  const second = encryptMercadoPagoToken(
    TOKEN, GYM_ID, "access_token"
  );

  assert.notEqual(first, second);
});

test("rejects credentials encrypted with another key", () => {
  const encrypted = encryptMercadoPagoToken(
    TOKEN, GYM_ID, "access_token"
  );

  process.env.MP_TOKEN_ENCRYPTION_KEY =
    randomBytes(32).toString("hex");

  assert.throws(() =>
    decryptMercadoPagoToken(
      encrypted, GYM_ID, "access_token"
    )
  );
});

test("rejects missing encryption key", () => {
  delete process.env.MP_TOKEN_ENCRYPTION_KEY;

  assert.throws(() =>
    encryptMercadoPagoToken(
      TOKEN, GYM_ID, "access_token"
    )
  );
});

test("rejects invalid encryption key", () => {
  process.env.MP_TOKEN_ENCRYPTION_KEY = "invalid-key";

  assert.throws(() =>
    encryptMercadoPagoToken(
      TOKEN, GYM_ID, "access_token"
    )
  );
});

test("rejects invalid gym identifiers", () => {
  for (const gymId of [0, -1, 1.5, NaN]) {
    assert.throws(() =>
      encryptMercadoPagoToken(
        TOKEN, gymId, "access_token"
      )
    );
  }
});

test("rejects empty credentials", () => {
  assert.throws(() =>
    encryptMercadoPagoToken(
      "", GYM_ID, "access_token"
    )
  );
});

test("rejects malformed encrypted credentials", () => {
  assert.throws(() =>
    decryptMercadoPagoToken(
      "invalid-token", GYM_ID, "access_token"
    )
  );
});


// ======================================================
// Seguridad OAuth PKCE - Kivra SaaS
// ======================================================

const PKCE_VERIFIER = randomBytes(32).toString("base64url");
const STATE_HASH = randomBytes(32).toString("hex");

test("PKCE encrypts verifier without exposing plaintext", () => {
  const encrypted = encryptMercadoPagoPkceVerifier(
    PKCE_VERIFIER,
    GYM_ID,
    STATE_HASH
  );

  assert.notEqual(encrypted, PKCE_VERIFIER);
  assert.ok(!encrypted.includes(PKCE_VERIFIER));
  assert.ok(encrypted.startsWith("v1:"));
});

test("PKCE decrypts the original verifier", () => {
  const encrypted = encryptMercadoPagoPkceVerifier(
    PKCE_VERIFIER,
    GYM_ID,
    STATE_HASH
  );

  assert.equal(
    decryptMercadoPagoPkceVerifier(
      encrypted,
      GYM_ID,
      STATE_HASH
    ),
    PKCE_VERIFIER
  );
});

test("PKCE rejects invalid verifier formats", () => {
  for (const verifier of [
    "",
    "short-verifier",
    "A".repeat(42),
    "A".repeat(44),
    "!".repeat(43),
  ]) {
    assert.throws(() =>
      encryptMercadoPagoPkceVerifier(
        verifier,
        GYM_ID,
        STATE_HASH
      )
    );
  }
});

test("PKCE rejects verifiers from another gym", () => {
  const encrypted = encryptMercadoPagoPkceVerifier(
    PKCE_VERIFIER,
    GYM_ID,
    STATE_HASH
  );

  assert.throws(() =>
    decryptMercadoPagoPkceVerifier(
      encrypted,
      GYM_ID + 1,
      STATE_HASH
    )
  );
});

test("PKCE rejects verifiers from another OAuth state", () => {
  const encrypted = encryptMercadoPagoPkceVerifier(
    PKCE_VERIFIER,
    GYM_ID,
    STATE_HASH
  );

  const anotherStateHash =
    randomBytes(32).toString("hex");

  assert.throws(() =>
    decryptMercadoPagoPkceVerifier(
      encrypted,
      GYM_ID,
      anotherStateHash
    )
  );
});

test("PKCE rejects tampered encrypted verifiers", () => {
  const encrypted = encryptMercadoPagoPkceVerifier(
    PKCE_VERIFIER,
    GYM_ID,
    STATE_HASH
  );

  const tampered =
    encrypted.slice(0, -1) +
    (encrypted.endsWith("0") ? "1" : "0");

  assert.throws(() =>
    decryptMercadoPagoPkceVerifier(
      tampered,
      GYM_ID,
      STATE_HASH
    )
  );
});

test("PKCE cannot be decrypted as a Mercado Pago token", () => {
  const encrypted = encryptMercadoPagoPkceVerifier(
    PKCE_VERIFIER,
    GYM_ID,
    STATE_HASH
  );

  for (const kind of ["access_token", "refresh_token"]) {
    assert.throws(() =>
      decryptMercadoPagoToken(
        encrypted,
        GYM_ID,
        kind
      )
    );
  }
});

test("Mercado Pago tokens cannot be decrypted as PKCE", () => {
  for (const kind of ["access_token", "refresh_token"]) {
    const encrypted = encryptMercadoPagoToken(
      PKCE_VERIFIER,
      GYM_ID,
      kind
    );

    assert.throws(() =>
      decryptMercadoPagoPkceVerifier(
        encrypted,
        GYM_ID,
        STATE_HASH
      )
    );
  }
});

test("PKCE generates different ciphertexts for the same verifier", () => {
  const first = encryptMercadoPagoPkceVerifier(
    PKCE_VERIFIER,
    GYM_ID,
    STATE_HASH
  );

  const second = encryptMercadoPagoPkceVerifier(
    PKCE_VERIFIER,
    GYM_ID,
    STATE_HASH
  );

  assert.notEqual(first, second);
});

test("PKCE rejects invalid OAuth state hashes", () => {
  for (const stateHash of [
    "",
    "invalid-hash",
    "a".repeat(63),
    "a".repeat(65),
    "z".repeat(64),
  ]) {
    assert.throws(() =>
      encryptMercadoPagoPkceVerifier(
        PKCE_VERIFIER,
        GYM_ID,
        stateHash
      )
    );
  }
});
