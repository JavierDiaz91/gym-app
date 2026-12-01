const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { randomBytes } = require("node:crypto");

const {
  encryptMercadoPagoToken,
  decryptMercadoPagoToken,
} = require("../dist/services/mercadopago-crypto.js");

const GYM_ID = 7;
const SELLER_ID = "123456789";

const dbPath = path.resolve(
  __dirname,
  "../dist/db/neon.js"
);

let config;
let locked;
let queries;
let providerCalls;
let providerResponse;

const originalFetch = global.fetch;

require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: {
    sql: async (strings, ...values) => {
      const text = strings.join("?");

      queries.push({ text, values });

      // Consultar credenciales.
      if (/^\s*SELECT\b/.test(text)) {
        return config ? [{ ...config }] : [];
      }

      // Guardar credenciales renovadas.
      if (/SET\s+access_token\s*=\s*\?/.test(text)) {
        if (!locked || !config) return [];

        config.access_token = values[0];
        config.refresh_token = values[1];

        config.public_key =
          values[2] ?? config.public_key;

        config.token_expires_at = values[3];

        locked = false;

        return [
          { tenant_id: String(GYM_ID) }
        ];
      }

      // Adquirir bloqueo de renovacion.
      if (/SET\s+refresh_lock_id\s*=\s*\?::uuid/.test(text)) {
        if (locked || !config) return [];

        locked = true;

        return [
          { tenant_id: String(GYM_ID) }
        ];
      }

      // Liberar bloqueo de renovacion.
      if (/SET\s+refresh_lock_id\s*=\s*NULL/.test(text)) {
        locked = false;
        return [];
      }

      throw new Error("Unexpected SQL query");
    },
  },
};

const {
  getMercadoPagoAccessToken,
} = require("../dist/services/mercadopago-tokens.js");

test.beforeEach(() => {
  process.env.MP_TOKEN_ENCRYPTION_KEY =
    randomBytes(32).toString("hex");

  process.env.MP_CLIENT_ID = "fake-client";
  process.env.MP_CLIENT_SECRET = "fake-secret";

  locked = false;
  queries = [];
  providerCalls = 0;

  config = {
    tenant_id: String(GYM_ID),
    access_token: encryptMercadoPagoToken(
      "ACCESS-ORIGINAL", GYM_ID, "access_token"
    ),
    refresh_token: encryptMercadoPagoToken(
      "REFRESH-ORIGINAL", GYM_ID, "refresh_token"
    ),
    public_key: "FAKE-PUBLIC-KEY",
    mp_user_id: SELLER_ID,
    token_expires_at: new Date(
      Date.now() + 3600000
    ).toISOString(),
  };

  providerResponse = {
    access_token: "ACCESS-RENOVADO",
    refresh_token: "REFRESH-RENOVADO",
    public_key: "NEW-PUBLIC-KEY",
    user_id: SELLER_ID,
    expires_in: 3600,
  };

  global.fetch = async () => {
    providerCalls++;

    return new Response(
      JSON.stringify(providerResponse),
      {
        status: 200,
        headers: {
          "Content-Type": "application/json",
        },
      }
    );
  };
});

test.afterEach(() => {
  global.fetch = originalFetch;

  delete process.env.MP_TOKEN_ENCRYPTION_KEY;
  delete process.env.MP_CLIENT_ID;
  delete process.env.MP_CLIENT_SECRET;
});

function expireToken() {
  config.token_expires_at = new Date(
    Date.now() - 60000
  ).toISOString();
}

test("rejects invalid gym identifiers", async () => {
  await assert.rejects(
    () => getMercadoPagoAccessToken(0),
    { code: "INVALID_GYM" }
  );

  assert.equal(queries.length, 0);
});

test("rejects gyms without a connected account", async () => {
  config = null;

  await assert.rejects(
    () => getMercadoPagoAccessToken(GYM_ID),
    { code: "ACCOUNT_NOT_CONNECTED" }
  );
});

test("returns a valid token without refreshing", async () => {
  const token = await getMercadoPagoAccessToken(GYM_ID);

  assert.equal(token, "ACCESS-ORIGINAL");
  assert.equal(providerCalls, 0);
});

test("refreshes expired credentials", async () => {
  expireToken();

  const token = await getMercadoPagoAccessToken(GYM_ID);

  assert.equal(token, "ACCESS-RENOVADO");
  assert.equal(providerCalls, 1);
  assert.equal(locked, false);
});

test("stores renewed credentials encrypted", async () => {
  expireToken();

  await getMercadoPagoAccessToken(GYM_ID);

  assert.notEqual(
    config.access_token,
    "ACCESS-RENOVADO"
  );

  assert.notEqual(
    config.refresh_token,
    "REFRESH-RENOVADO"
  );

  assert.equal(
    decryptMercadoPagoToken(
      config.access_token,
      GYM_ID,
      "access_token"
    ),
    "ACCESS-RENOVADO"
  );

  assert.equal(
    decryptMercadoPagoToken(
      config.refresh_token,
      GYM_ID,
      "refresh_token"
    ),
    "REFRESH-RENOVADO"
  );
});

test("refreshes credentials close to expiration", async () => {
  config.token_expires_at = new Date(
    Date.now() + 60000
  ).toISOString();

  const token = await getMercadoPagoAccessToken(GYM_ID);

  assert.equal(token, "ACCESS-RENOVADO");
  assert.equal(providerCalls, 1);
});

test("rejects a refresh when another operation holds the lock", async () => {
  expireToken();
  locked = true;

  await assert.rejects(
    () => getMercadoPagoAccessToken(GYM_ID),
    { code: "REFRESH_IN_PROGRESS" }
  );

  assert.equal(providerCalls, 0);
  assert.equal(locked, true);
});

test("requires reconnection when refresh token is missing", async () => {
  expireToken();
  config.refresh_token = null;

  await assert.rejects(
    () => getMercadoPagoAccessToken(GYM_ID),
    { code: "RECONNECT_REQUIRED" }
  );

  assert.equal(locked, false);
});

test("rejects a different Mercado Pago account", async () => {
  expireToken();
  providerResponse.user_id = "999999999";

  await assert.rejects(
    () => getMercadoPagoAccessToken(GYM_ID),
    { code: "ACCOUNT_MISMATCH" }
  );

  assert.equal(locked, false);
});

test("handles rejected refresh credentials", async () => {
  expireToken();

  global.fetch = async () =>
    new Response(
      JSON.stringify({ error: "invalid_grant" }),
      { status: 400 }
    );

  await assert.rejects(
    () => getMercadoPagoAccessToken(GYM_ID),
    { code: "RECONNECT_REQUIRED" }
  );

  assert.equal(locked, false);
});

test("handles provider connection failures", async () => {
  expireToken();

  global.fetch = async () => {
    throw new Error("Network unavailable");
  };

  await assert.rejects(
    () => getMercadoPagoAccessToken(GYM_ID),
    { code: "PROVIDER_UNAVAILABLE" }
  );

  assert.equal(locked, false);
});

test("rejects invalid provider responses", async () => {
  expireToken();
  providerResponse.access_token = "";

  await assert.rejects(
    () => getMercadoPagoAccessToken(GYM_ID),
    { code: "INVALID_PROVIDER_RESPONSE" }
  );

  assert.equal(locked, false);
});