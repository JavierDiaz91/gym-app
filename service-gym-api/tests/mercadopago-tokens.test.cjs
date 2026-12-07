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
let sellerResponse;
let sellerStatus;
let sellerCalls;
let originalEnvironment;

const originalFetch = global.fetch;


// Simulacion de la base de datos.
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

        // Verificar que el UPDATE incluya el ambiente.
        assert.match(
          text,
          /AND\s+live_mode\s*=\s*\?::boolean/
        );

        const expectedLiveMode =
          values[values.length - 1];

        // Impedir actualizaciones de otro ambiente.
        if (config.live_mode !== expectedLiveMode) {
          return [];
        }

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

// Configuracion inicial de cada prueba.
test.beforeEach(() => {
  originalEnvironment = { ...process.env };
  delete process.env.MP_OAUTH_REQUEST_TEST_TOKEN;
  process.env.MP_OAUTH_ALLOWED_TEST_SELLER_ID = SELLER_ID;
  process.env.MP_TOKEN_ENCRYPTION_KEY =
    randomBytes(32).toString("hex");

  process.env.MP_CLIENT_ID = "fake-client";
  process.env.MP_CLIENT_SECRET = "fake-secret";
  process.env.MP_OAUTH_TEST_MODE = "true";

  locked = false;
  queries = [];
  providerCalls = 0;

  config = {
    tenant_id: String(GYM_ID),

    access_token: encryptMercadoPagoToken(
      "ACCESS-ORIGINAL",
      GYM_ID,
      "access_token"
    ),

    refresh_token: encryptMercadoPagoToken(
      "REFRESH-ORIGINAL",
      GYM_ID,
      "refresh_token"
    ),

    public_key: "FAKE-PUBLIC-KEY",
    mp_user_id: SELLER_ID,
    live_mode: false,

    token_expires_at: new Date(
      Date.now() + 3600000
    ).toISOString(),
  };

  providerResponse = {
    access_token: "TEST-ACCESS-RENOVADO",
    refresh_token: "REFRESH-RENOVADO",
    public_key: "NEW-PUBLIC-KEY",
    user_id: SELLER_ID,
    expires_in: 3600,
    live_mode: false,
  };

  sellerCalls = 0;
  sellerStatus = 200;
  sellerResponse = { id: SELLER_ID, site_id: "MLA", tags: ["test_user"] };

  global.fetch = async (url, options) => {
    if (url === "https://api.mercadopago.com/users/me") {
      sellerCalls++;
      assert.equal(options.method, "GET");
      const expectedToken =
  providerCalls === 0
    ? decryptMercadoPagoToken(
        config.access_token,
        GYM_ID,
        "access_token"
      )
    : providerResponse.access_token;

assert.equal(
  options.headers.Authorization,
  `Bearer ${expectedToken}`
);
      assert.equal(options.redirect, "error");
      return new Response(JSON.stringify(sellerResponse), {
        status: sellerStatus,
        headers: { "Content-Type": "application/json" },
      });
    }
    assert.equal(url, "https://api.mercadopago.com/oauth/token");
    assert.equal(options.method, "POST");
    assert.equal(options.body.get("grant_type"), "refresh_token");
    assert.equal(options.body.get("refresh_token"), "REFRESH-ORIGINAL");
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

// Limpiar configuracion despues de cada prueba.
test.afterEach(() => {
  global.fetch = originalFetch;

  for (const key of ["MP_TOKEN_ENCRYPTION_KEY", "MP_CLIENT_ID", "MP_CLIENT_SECRET", "MP_OAUTH_TEST_MODE", "MP_OAUTH_REQUEST_TEST_TOKEN", "MP_OAUTH_ALLOWED_TEST_SELLER_ID"]) {
    if (originalEnvironment[key] === undefined) delete process.env[key];
    else process.env[key] = originalEnvironment[key];
  }
});

// Forzar vencimiento de un token.
function expireToken() {
  config.token_expires_at = new Date(
    Date.now() - 60000
  ).toISOString();
}

// ==================================================
// 1. VALIDACION GENERAL DE CREDENCIALES
// ==================================================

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

// ==================================================
// 2. RENOVACION Y CIFRADO DE CREDENCIALES
// ==================================================

test("refreshes expired credentials", async () => {
  expireToken();

  const token = await getMercadoPagoAccessToken(GYM_ID);

  assert.equal(token, "TEST-ACCESS-RENOVADO");
  assert.equal(sellerCalls, 1);
  assert.equal(providerCalls, 1);
  assert.equal(locked, false);
});

test("stores renewed credentials encrypted", async () => {
  expireToken();

  await getMercadoPagoAccessToken(GYM_ID);

  assert.notEqual(
    config.access_token,
    "TEST-ACCESS-RENOVADO"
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
    "TEST-ACCESS-RENOVADO"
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

  assert.equal(token, "TEST-ACCESS-RENOVADO");
  assert.equal(sellerCalls, 1);
  assert.equal(providerCalls, 1);
});

// ==================================================
// 3. CONCURRENCIA Y SEGURIDAD DE LA CUENTA
// ==================================================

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

// ==================================================
// 4. ERRORES DEL PROVEEDOR
// ==================================================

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

// ==================================================
// 5. AISLAMIENTO DE AMBIENTES DURANTE LA RENOVACION
// ==================================================

test("rejects refresh when OAuth mode is missing", async () => {
  expireToken();

  delete process.env.MP_OAUTH_TEST_MODE;

  await assert.rejects(
    () => getMercadoPagoAccessToken(GYM_ID),
    { code: "OAUTH_MODE_NOT_CONFIGURED" }
  );

  assert.equal(providerCalls, 0);
  assert.equal(locked, false);
});

test("rejects production tokens in test mode", async () => {
  expireToken();

  providerResponse.access_token = "APP_USR-ACCESS-RENOVADO";
  providerResponse.live_mode = true;

  const originalAccess = config.access_token;
  const originalRefresh = config.refresh_token;

  await assert.rejects(
    () => getMercadoPagoAccessToken(GYM_ID),
    { code: "TOKEN_MODE_MISMATCH" }
  );

  assert.equal(providerCalls, 1);
  assert.equal(config.access_token, originalAccess);
  assert.equal(config.refresh_token, originalRefresh);
  assert.equal(locked, false);
});

test("rejects test tokens in production mode", async () => {
  expireToken();

  process.env.MP_OAUTH_TEST_MODE = "false";
  config.live_mode = true;
  providerResponse.live_mode = false;

  const originalAccess = config.access_token;
  const originalRefresh = config.refresh_token;

  await assert.rejects(
    () => getMercadoPagoAccessToken(GYM_ID),
    { code: "TOKEN_MODE_MISMATCH" }
  );

  assert.equal(providerCalls, 1);
  assert.equal(config.access_token, originalAccess);
  assert.equal(config.refresh_token, originalRefresh);
  assert.equal(locked, false);
});

test("rejects APP_USR tokens without live_mode", async () => {
  expireToken();
  providerResponse.access_token = "APP_USR-ACCESS-RENOVADO";

  delete providerResponse.live_mode;

  await assert.rejects(
    () => getMercadoPagoAccessToken(GYM_ID),
    { code: "TOKEN_MODE_MISMATCH" }
  );

  assert.equal(providerCalls, 1);
  assert.equal(locked, false);
});

test("accepts production tokens in production mode", async () => {
  expireToken();

  process.env.MP_OAUTH_TEST_MODE = "false";
  config.live_mode = true;
  providerResponse.access_token = "APP_USR-ACCESS-RENOVADO";
  providerResponse.live_mode = true;
  sellerResponse.tags = [];

  const token = await getMercadoPagoAccessToken(GYM_ID);

  assert.equal(token, "APP_USR-ACCESS-RENOVADO");
  assert.equal(sellerCalls, 1);
  assert.equal(providerCalls, 1);
  assert.equal(locked, false);
});

// ==================================================
// 6. AISLAMIENTO DE TOKENS ALMACENADOS
// ==================================================

test("rejects stored production tokens in test mode", async () => {
  config.live_mode = true;

  await assert.rejects(
    () => getMercadoPagoAccessToken(GYM_ID),
    { code: "TOKEN_MODE_MISMATCH" }
  );

  assert.equal(providerCalls, 0);
  assert.equal(locked, false);
});

test("rejects stored test tokens in production mode", async () => {
  process.env.MP_OAUTH_TEST_MODE = "false";

  await assert.rejects(
    () => getMercadoPagoAccessToken(GYM_ID),
    { code: "TOKEN_MODE_MISMATCH" }
  );

  assert.equal(providerCalls, 0);
  assert.equal(locked, false);
});

test("rejects stored tokens with unknown environment", async () => {
  config.live_mode = null;

  await assert.rejects(
    () => getMercadoPagoAccessToken(GYM_ID),
    { code: "RECONNECT_REQUIRED" }
  );

  assert.equal(providerCalls, 0);
  assert.equal(locked, false);
});

test("rejects valid tokens when OAuth mode is missing", async () => {
  delete process.env.MP_OAUTH_TEST_MODE;

  await assert.rejects(
    () => getMercadoPagoAccessToken(GYM_ID),
    { code: "OAUTH_MODE_NOT_CONFIGURED" }
  );

  assert.equal(providerCalls, 0);
  assert.equal(locked, false);
});

test("rejects invalid OAuth mode configuration", async () => {
  process.env.MP_OAUTH_TEST_MODE = "invalid";

  await assert.rejects(
    () => getMercadoPagoAccessToken(GYM_ID),
    { code: "OAUTH_MODE_NOT_CONFIGURED" }
  );

  assert.equal(providerCalls, 0);
  assert.equal(locked, false);
});

test("accepts stored production tokens in production mode", async () => {
  process.env.MP_OAUTH_TEST_MODE = "false";
  config.live_mode = true;
  sellerResponse.tags = [];

  config.access_token = encryptMercadoPagoToken(
    "APP_USR-ACCESS-ORIGINAL",
    GYM_ID,
    "access_token"
  );

  const token = await getMercadoPagoAccessToken(GYM_ID);

  assert.equal(token, "APP_USR-ACCESS-ORIGINAL");
  assert.equal(sellerCalls, 1);
  assert.equal(providerCalls, 0);
  assert.equal(locked, false);
});


test("rejects environment changes after acquiring the lock", async () => {
  expireToken();

  const originalSql = require.cache[dbPath].exports.sql;

  require.cache[dbPath].exports.sql = async (
    strings,
    ...values
  ) => {
    const result = await originalSql(strings, ...values);

    if (
      /SET\s+refresh_lock_id\s*=\s*\?::uuid/.test(
        strings.join("?")
      )
    ) {
      config.live_mode = true;
    }

    return result;
  };

  try {
    await assert.rejects(
      () => getMercadoPagoAccessToken(GYM_ID),
      { code: "TOKEN_MODE_MISMATCH" }
    );

    assert.equal(providerCalls, 0);
    assert.equal(locked, false);
  } finally {
    require.cache[dbPath].exports.sql = originalSql;
  }
});

test("rejects environment changes during token refresh", async () => {
  expireToken();

  const originalAccess = config.access_token;
  const originalRefresh = config.refresh_token;

  const simulatedFetch = global.fetch;

  global.fetch = async (...args) => {
    config.live_mode = true;
    return simulatedFetch(...args);
  };

  await assert.rejects(
    () => getMercadoPagoAccessToken(GYM_ID),
    { code: "REFRESH_LOCK_LOST" }
  );

  assert.equal(providerCalls, 1);
  assert.equal(config.access_token, originalAccess);
  assert.equal(config.refresh_token, originalRefresh);
  assert.equal(locked, false);
});

test("rejects unknown environment during token refresh", async () => {
  expireToken();

  const originalAccess = config.access_token;
  const originalRefresh = config.refresh_token;

  const simulatedFetch = global.fetch;

  global.fetch = async (...args) => {
    config.live_mode = null;
    return simulatedFetch(...args);
  };

  await assert.rejects(
    () => getMercadoPagoAccessToken(GYM_ID),
    { code: "REFRESH_LOCK_LOST" }
  );

  assert.equal(providerCalls, 1);
  assert.equal(config.access_token, originalAccess);
  assert.equal(config.refresh_token, originalRefresh);
  assert.equal(locked, false);
});

// Regresiones de la resolucion del ambiente OAuth.
test("accepts TEST refresh tokens without live_mode", async () => {
  expireToken();
  delete providerResponse.live_mode;
  const token = await getMercadoPagoAccessToken(GYM_ID);
  assert.equal(token, "TEST-ACCESS-RENOVADO");
  assert.equal(config.live_mode, false);
  assert.equal(decryptMercadoPagoToken(config.access_token, GYM_ID, "access_token"), token);
  assert.equal(providerCalls, 1);
  assert.equal(locked, false);
});

test("rejects contradictory TEST token with live_mode true", async () => {
  expireToken();
  providerResponse.live_mode = true;
  const originalAccess = config.access_token;
  const originalRefresh = config.refresh_token;
  await assert.rejects(
    () => getMercadoPagoAccessToken(GYM_ID),
    { code: "TOKEN_MODE_MISMATCH" }
  );
  assert.equal(config.access_token, originalAccess);
  assert.equal(config.refresh_token, originalRefresh);
  assert.equal(providerCalls, 1);
  assert.equal(locked, false);
});

// Regresiones: verificar el vendedor real mediante respuestas HTTP simuladas.
for (const [name, change] of [
  ["rejects an unauthorized seller identity", () => { sellerResponse.id = "999999999"; }],
  ["rejects a seller outside Argentina", () => { sellerResponse.site_id = "MLB"; }],
  ["rejects a non-test seller", () => { sellerResponse.tags = []; }],
  ["rejects failed seller verification", () => { sellerStatus = 503; }],
  ["rejects missing allowed seller configuration", () => { delete process.env.MP_OAUTH_ALLOWED_TEST_SELLER_ID; }],
]) {
  test(name, async () => {
    expireToken();
    const originalAccess = config.access_token;
    const originalRefresh = config.refresh_token;
    change();
    await assert.rejects(() => getMercadoPagoAccessToken(GYM_ID), { code: "ACCOUNT_MISMATCH" });
    assert.equal(providerCalls, 1);
    assert.equal(sellerCalls, name.includes("missing allowed") ? 0 : 1);
    assert.equal(config.access_token, originalAccess);
    assert.equal(config.refresh_token, originalRefresh);
    assert.equal(locked, false);
    assert.equal(queries.some(q => /SET\s+access_token\s*=/.test(q.text)), false);
  });
}

for (const [name, change] of [
  ["rejects production seller identity mismatch", () => {
    sellerResponse.id = "999999999";
  }],
  ["rejects production seller outside Argentina", () => {
    sellerResponse.site_id = "MLB";
  }],
  ["rejects test seller in production", () => {
    sellerResponse.tags = ["test_user"];
  }],
  ["rejects missing production seller tags", () => {
    delete sellerResponse.tags;
  }],
  ["rejects invalid production seller tags", () => {
    sellerResponse.tags = [123];
  }],
  ["rejects failed production seller verification", () => {
    sellerStatus = 503;
  }],
]) {
  test(name, async () => {
    expireToken();

    process.env.MP_OAUTH_TEST_MODE = "false";
    config.live_mode = true;

    providerResponse.access_token =
      "APP_USR-ACCESS-RENOVADO";

    providerResponse.live_mode = true;
    sellerResponse.tags = [];

    const originalAccess = config.access_token;
    const originalRefresh = config.refresh_token;

    change();

    await assert.rejects(
      () => getMercadoPagoAccessToken(GYM_ID),
      { code: "ACCOUNT_MISMATCH" }
    );

    assert.equal(providerCalls, 1);
    assert.equal(sellerCalls, 1);
    assert.equal(config.access_token, originalAccess);
    assert.equal(config.refresh_token, originalRefresh);
    assert.equal(locked, false);

    assert.equal(
      queries.some(q => /SET\s+access_token\s*=/.test(q.text)),
      false
    );
  });
}