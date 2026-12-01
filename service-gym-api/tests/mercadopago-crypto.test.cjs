const test = require("node:test");
const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");

const {
  encryptMercadoPagoToken,
  decryptMercadoPagoToken,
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