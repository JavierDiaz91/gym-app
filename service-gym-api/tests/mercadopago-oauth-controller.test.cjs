const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { randomBytes } = require("node:crypto");

const {
  decryptMercadoPagoToken,
} = require("../dist/services/mercadopago-crypto.js");

// ============================================
// 1. Configuracion del entorno de pruebas
// ============================================

const GYM_ID = 7;
const BROWSER_BINDING = "A".repeat(43);
const STATE = "B".repeat(43);
const CODE_CHALLENGE = "C".repeat(43);

let createdStates;
let consumedStates;
let providerCalls;
let databaseCalls;
let databaseQueries;
let databaseResult;
let sellerVerificationCalls;
let sellerVerificationError;
let oauthGeneration;
let currentGeneration;

const originalFetch = global.fetch;

const dbPath = path.resolve(
  __dirname,
  "../dist/db/neon.js"
);

const statePath = path.resolve(
  __dirname,
  "../dist/services/mercadopago-oauth-state.js"
);

// ============================================
// 2. Simular la base de datos
// ============================================

require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: {
    sql: async (strings, ...values) => {
      databaseCalls++;

      databaseQueries.push({
        text: strings.join("?"),
        values,
      });

      if (databaseResult === null) {
        throw new Error("Unexpected database access");
      }

      // Model the generation guard in the storage query.
      if (values[3] !== currentGeneration) return [];
      return databaseResult;
    },
  },
};

// ============================================
// 3. Simular el servicio OAuth State
// ============================================

class MockOAuthStateError extends Error {}

require.cache[statePath] = {
  id: statePath,
  filename: statePath,
  loaded: true,
  exports: {
    MercadoPagoOAuthStateError: MockOAuthStateError,

    createMercadoPagoOAuthState: async () => {
      createdStates++;

      return {
        state: STATE,
        codeChallenge: CODE_CHALLENGE,
      };
    },

    consumeMercadoPagoOAuthState: async () => {
      consumedStates++;

      return {
        gymId: GYM_ID,
        userId: 27,
        sessionVersion: 0,
        codeVerifier: "D".repeat(43),
        oauthGeneration,
      };
    },
  },
};

// Isolate seller verification from the controller; no real HTTP requests.
const accountModePath = require.resolve("../dist/services/mercadopago-account-mode.js");
require.cache[accountModePath] = {
  id: accountModePath,
  filename: accountModePath,
  loaded: true,
  exports: {
    verifyMercadoPagoTestSeller: async (token, sellerId) => {
  sellerVerificationCalls.push({ token, sellerId });
  if (sellerVerificationError) throw sellerVerificationError;
},

verifyMercadoPagoProductionSeller: async (token, sellerId) => {
  sellerVerificationCalls.push({
    token,
    sellerId,
    mode: "production",
  });

  if (sellerVerificationError) throw sellerVerificationError;
},
  },
};

const {
  connectMercadoPago,
  mercadoPagoCallback,
} = require(
  "../dist/controllers/mercadopago.controller.js"
);

// ============================================
// 4. Simular Request y Response de Express
// ============================================

function createRequest(body = {}) {
  return {
    auth: {
      userId: 27,
      role: "admin",
      gymId: GYM_ID,
      gymStatus: "active",
      sessionVersion: 0,
    },
    body,
  };
}

function createResponse() {
  return {
    statusCode: 200,
    body: null,
    headers: {},

    setHeader(name, value) {
      this.headers[name] = value;
      return this;
    },

    status(code) {
      this.statusCode = code;
      return this;
    },

    json(body) {
      this.body = body;
      return this;
    },
  };
}

function createConnectRequest() {
  return createRequest({
    browserBinding: BROWSER_BINDING,
  });
}

function createCallbackRequest() {
  return createRequest({
    code: "fake-authorization-code",
    state: STATE,
    browserBinding: BROWSER_BINDING,
  });
}

// 5. Preparar y limpiar cada prueba
test.beforeEach(() => {
  process.env.MP_CLIENT_ID = "fake-client";
  process.env.MP_CLIENT_SECRET = "fake-secret";
  process.env.MP_OAUTH_TEST_MODE = "true";
  process.env.MP_TOKEN_ENCRYPTION_KEY =
  randomBytes(32).toString("hex");
  process.env.MP_OAUTH_REDIRECT_URI =
    "https://kivra.example.com/api/mercadopago/callback";

  delete process.env.MP_OAUTH_REQUEST_TEST_TOKEN;
  sellerVerificationCalls = [];
  sellerVerificationError = null;
  oauthGeneration = 4;
  currentGeneration = 4;
  createdStates = 0;
  consumedStates = 0;
  providerCalls = 0;
  databaseCalls = 0;
databaseQueries = [];
databaseResult = null;
  global.fetch = async () => {
    providerCalls++;
    throw new Error("Unexpected provider request");
  };
});

test.afterEach(() => {
  global.fetch = originalFetch;

  delete process.env.MP_CLIENT_ID;
  delete process.env.MP_CLIENT_SECRET;
  delete process.env.MP_OAUTH_TEST_MODE;
  delete process.env.MP_OAUTH_REQUEST_TEST_TOKEN;
  delete process.env.MP_OAUTH_REDIRECT_URI;
  delete process.env.MP_TOKEN_ENCRYPTION_KEY;
});

// ============================================
// 6. Pruebas de inicio OAuth
// ============================================

test("connect rejects missing OAuth mode", async () => {
  delete process.env.MP_OAUTH_TEST_MODE;

  const res = createResponse();

  await connectMercadoPago(
    createConnectRequest(),
    res
  );

  assert.equal(res.statusCode, 503);
  assert.equal(
    res.body.code,
    "OAUTH_MODE_NOT_CONFIGURED"
  );
  assert.equal(createdStates, 0);
  assert.equal(providerCalls, 0);
  assert.equal(databaseCalls, 0);
});

test("connect rejects invalid OAuth mode", async () => {
  process.env.MP_OAUTH_TEST_MODE = "invalid";

  const res = createResponse();

  await connectMercadoPago(
    createConnectRequest(),
    res
  );

  assert.equal(res.statusCode, 503);
  assert.equal(createdStates, 0);
  assert.equal(providerCalls, 0);
  assert.equal(databaseCalls, 0);
});

test("connect rejects missing client secret", async () => {
  delete process.env.MP_CLIENT_SECRET;

  const res = createResponse();

  await connectMercadoPago(
    createConnectRequest(),
    res
  );

  assert.equal(res.statusCode, 500);
  assert.equal(
    res.body.code,
    "MP_CONFIGURATION_ERROR"
  );
  assert.equal(createdStates, 0);
  assert.equal(providerCalls, 0);
  assert.equal(databaseCalls, 0);
});

test("connect accepts valid test mode", async () => {
  const res = createResponse();

  await connectMercadoPago(
    createConnectRequest(),
    res
  );

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.success, true);
  assert.equal(createdStates, 1);
  assert.equal(providerCalls, 0);
  assert.equal(databaseCalls, 0);

  const url = new URL(res.body.authorizationUrl);

  assert.equal(
    url.origin,
    "https://auth.mercadopago.com"
  );

  assert.equal(url.pathname, "/authorization");
  assert.equal(url.searchParams.get("state"), STATE);

  assert.equal(
    url.searchParams.get("code_challenge"),
    CODE_CHALLENGE
  );

  assert.equal(
    url.searchParams.get("code_challenge_method"),
    "S256"
  );

  assert.equal(
    url.searchParams.has("client_secret"),
    false
  );

  assert.equal(
    url.searchParams.has("code_verifier"),
    false
  );
});

test("connect accepts valid production mode", async () => {
  process.env.MP_OAUTH_TEST_MODE = "false";

  const res = createResponse();

  await connectMercadoPago(
    createConnectRequest(),
    res
  );

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.success, true);
  assert.equal(createdStates, 1);
  assert.equal(providerCalls, 0);
  assert.equal(databaseCalls, 0);
});

// ============================================
// 7. Pruebas de callback OAuth
// ============================================

test("callback rejects missing OAuth mode before consuming state", async () => {
  delete process.env.MP_OAUTH_TEST_MODE;

  const res = createResponse();

  await mercadoPagoCallback(
    createCallbackRequest(),
    res
  );

  assert.equal(res.statusCode, 503);
  assert.equal(
    res.body.code,
    "oauth_mode_not_configured"
  );
  assert.equal(consumedStates, 0);
  assert.equal(providerCalls, 0);
  assert.equal(databaseCalls, 0);
});

test("callback rejects invalid OAuth mode before consuming state", async () => {
  process.env.MP_OAUTH_TEST_MODE = "invalid";

  const res = createResponse();

  await mercadoPagoCallback(
    createCallbackRequest(),
    res
  );

  assert.equal(res.statusCode, 503);
  assert.equal(consumedStates, 0);
  assert.equal(providerCalls, 0);
  assert.equal(databaseCalls, 0);
});

test("callback rejects missing client secret before consuming state", async () => {
  delete process.env.MP_CLIENT_SECRET;

  const res = createResponse();

  await mercadoPagoCallback(
    createCallbackRequest(),
    res
  );

  assert.equal(res.statusCode, 500);
  assert.equal(
    res.body.code,
    "configuration_error"
  );
  assert.equal(consumedStates, 0);
  assert.equal(providerCalls, 0);
  assert.equal(databaseCalls, 0);
});


// ============================================
// 8. Pruebas de intercambio de tokens OAuth
// ============================================

function createProviderResponse(overrides = {}) {
  return {
    access_token: "TEST-FAKE-ACCESS-TOKEN",
    refresh_token: "FAKE-REFRESH-TOKEN",
    public_key: "FAKE-PUBLIC-KEY",
    user_id: 123456789,
    expires_in: 3600,
    live_mode: false,
    ...overrides,
  };
}

function mockProviderResponse(data, status = 200) {
  global.fetch = async (url, options) => {
    providerCalls++;

    assert.equal(
      url,
      "https://api.mercadopago.com/oauth/token"
    );

    assert.equal(options.method, "POST");
    assert.equal(options.redirect, "error");

    assert.equal(
      options.headers["Content-Type"],
      "application/json"
    );

    const body = JSON.parse(options.body);

    assert.equal(
      body.grant_type,
      "authorization_code"
    );

    assert.equal(
      body.code_verifier,
      "D".repeat(43)
    );

    assert.equal(
      body.test_token,
      process.env.MP_OAUTH_TEST_MODE === "true"
    );

    return new Response(JSON.stringify(data), {
      status,
      headers: {
        "Content-Type": "application/json",
      },
    });
  };
}

test("callback rejects production tokens in test mode", async () => {
  mockProviderResponse(
    createProviderResponse({
      access_token: "APP_USR-FAKE-ACCESS-TOKEN",
      live_mode: true,
    })
  );

  const res = createResponse();

  await mercadoPagoCallback(
    createCallbackRequest(),
    res
  );

  assert.equal(res.statusCode, 502);
  assert.equal(res.body.code, "oauth_token_mode_mismatch");
  assert.equal(consumedStates, 1);
  assert.equal(providerCalls, 1);
  assert.equal(databaseCalls, 0);
});

test("callback rejects test tokens in production mode", async () => {
  process.env.MP_OAUTH_TEST_MODE = "false";

  mockProviderResponse(
    createProviderResponse({ live_mode: false })
  );

  const res = createResponse();

  await mercadoPagoCallback(
    createCallbackRequest(),
    res
  );

  assert.equal(res.statusCode, 502);
  assert.equal(res.body.code, "oauth_token_mode_mismatch");
  assert.equal(consumedStates, 1);
  assert.equal(providerCalls, 1);
  assert.equal(databaseCalls, 0);
});

test("callback rejects APP_USR tokens without live_mode", async () => {
  const data = createProviderResponse({
    access_token: "APP_USR-FAKE-ACCESS-TOKEN",
  });

  delete data.live_mode;

  mockProviderResponse(data);

  const res = createResponse();

  await mercadoPagoCallback(
    createCallbackRequest(),
    res
  );

  assert.equal(res.statusCode, 502);
  assert.equal(res.body.code, "oauth_token_mode_mismatch");
  assert.equal(databaseCalls, 0);
});

test("callback rejects non-boolean live_mode", async () => {
  mockProviderResponse(
    createProviderResponse({ live_mode: "false" })
  );

  const res = createResponse();

  await mercadoPagoCallback(
    createCallbackRequest(),
    res
  );

  assert.equal(res.statusCode, 502);
  assert.equal(res.body.code, "oauth_token_mode_mismatch");
  assert.equal(databaseCalls, 0);
});

test("callback rejects missing access token", async () => {
  mockProviderResponse(
    createProviderResponse({ access_token: "" })
  );

  const res = createResponse();

  await mercadoPagoCallback(
    createCallbackRequest(),
    res
  );

  assert.equal(res.statusCode, 502);
  assert.equal(res.body.code, "invalid_token_response");
  assert.equal(databaseCalls, 0);
});

test("callback rejects missing refresh token", async () => {
  mockProviderResponse(
    createProviderResponse({ refresh_token: "" })
  );

  const res = createResponse();

  await mercadoPagoCallback(
    createCallbackRequest(),
    res
  );

  assert.equal(res.statusCode, 502);
  assert.equal(res.body.code, "invalid_token_response");
  assert.equal(databaseCalls, 0);
});

test("callback rejects invalid expiration", async () => {
  mockProviderResponse(
    createProviderResponse({ expires_in: 0 })
  );

  const res = createResponse();

  await mercadoPagoCallback(
    createCallbackRequest(),
    res
  );

  assert.equal(res.statusCode, 502);
  assert.equal(res.body.code, "invalid_token_response");
  assert.equal(databaseCalls, 0);
});

test("callback rejects invalid seller identifier", async () => {
  mockProviderResponse(
    createProviderResponse({ user_id: "invalid" })
  );

  const res = createResponse();

  await mercadoPagoCallback(
    createCallbackRequest(),
    res
  );

  assert.equal(res.statusCode, 502);
  assert.equal(res.body.code, "invalid_token_response");
  assert.equal(databaseCalls, 0);
});

test("callback rejects malformed JSON", async () => {
  global.fetch = async () => {
    providerCalls++;

    return new Response("INVALID JSON", {
      status: 200,
      headers: {
        "Content-Type": "application/json",
      },
    });
  };

  const res = createResponse();

  await mercadoPagoCallback(
    createCallbackRequest(),
    res
  );

  assert.equal(res.statusCode, 502);
  assert.equal(res.body.code, "invalid_token_response");
  assert.equal(databaseCalls, 0);
});

test("callback rejects null provider response", async () => {
  mockProviderResponse(null);

  const res = createResponse();

  await mercadoPagoCallback(
    createCallbackRequest(),
    res
  );

  assert.equal(res.statusCode, 502);
  assert.equal(res.body.code, "invalid_token_response");
  assert.equal(databaseCalls, 0);
});

test("callback handles rejected token exchange", async () => {
  mockProviderResponse(
    { error: "invalid_grant" },
    400
  );

  const res = createResponse();

  await mercadoPagoCallback(
    createCallbackRequest(),
    res
  );

  assert.equal(res.statusCode, 502);
  assert.equal(res.body.code, "token_exchange_failed");
  assert.equal(consumedStates, 1);
  assert.equal(providerCalls, 1);
  assert.equal(databaseCalls, 0);
});

// ============================================
// 9. Pruebas de almacenamiento seguro OAuth
// ============================================

test("callback stores test credentials encrypted", async () => {
  databaseResult = [
    { tenant_id: String(GYM_ID) },
  ];

  mockProviderResponse(createProviderResponse());

  const res = createResponse();

  await mercadoPagoCallback(
    createCallbackRequest(),
    res
  );

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.success, true);
  assert.equal(consumedStates, 1);
  assert.equal(providerCalls, 1);
  assert.equal(databaseCalls, 1);

  const query = databaseQueries[0];

  assert.match(
    query.text,
    /INSERT INTO public\.tenant_payment_configs/
  );

  const [
    actorId, sessionVersion, gymId, generation,
    tenantId,
    encryptedAccess,
    encryptedRefresh,
    publicKey,
    sellerId,
    expiresAt,
    liveMode,
    auditActorId,
  ] = query.values;

  assert.deepEqual([actorId, sessionVersion, gymId, generation, auditActorId], [27, 0, GYM_ID, oauthGeneration, 27]);

  assert.equal(tenantId, String(GYM_ID));

  assert.notEqual(
    encryptedAccess,
    "TEST-FAKE-ACCESS-TOKEN"
  );

  assert.notEqual(
    encryptedRefresh,
    "FAKE-REFRESH-TOKEN"
  );

  assert.match(encryptedAccess, /^v1:/);
  assert.match(encryptedRefresh, /^v1:/);

  assert.equal(
    decryptMercadoPagoToken(
      encryptedAccess,
      GYM_ID,
      "access_token"
    ),
    "TEST-FAKE-ACCESS-TOKEN"
  );

  assert.equal(
    decryptMercadoPagoToken(
      encryptedRefresh,
      GYM_ID,
      "refresh_token"
    ),
    "FAKE-REFRESH-TOKEN"
  );

  assert.equal(publicKey, "FAKE-PUBLIC-KEY");
  assert.equal(sellerId, "123456789");
  assert.equal(liveMode, false);

  assert.ok(
    new Date(expiresAt).getTime() > Date.now()
  );

  assert.equal(
    JSON.stringify(query.values).includes(
      "TEST-FAKE-ACCESS-TOKEN"
    ),
    false
  );

  assert.equal(
    JSON.stringify(query.values).includes(
      "FAKE-REFRESH-TOKEN"
    ),
    false
  );
});

test("callback stores production mode correctly", async () => {
  process.env.MP_OAUTH_TEST_MODE = "false";

  databaseResult = [
    { tenant_id: String(GYM_ID) },
  ];

  mockProviderResponse(
    createProviderResponse({
      access_token: "APP_USR-FAKE-ACCESS-TOKEN",
      live_mode: true,
    })
  );

  const res = createResponse();

  await mercadoPagoCallback(
    createCallbackRequest(),
    res
  );

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.success, true);
  assert.equal(databaseCalls, 1);

  assert.equal(
    databaseQueries[0].values[10],
    true
  );
});

test("callback binds encrypted credentials to the correct gym", async () => {
  databaseResult = [
    { tenant_id: String(GYM_ID) },
  ];

  mockProviderResponse(createProviderResponse());

  const res = createResponse();

  await mercadoPagoCallback(
    createCallbackRequest(),
    res
  );

  assert.equal(res.statusCode, 200);

  const encryptedAccess =
    databaseQueries[0].values[5];

  const encryptedRefresh =
    databaseQueries[0].values[6];

  assert.throws(() =>
    decryptMercadoPagoToken(
      encryptedAccess,
      GYM_ID + 1,
      "access_token"
    )
  );

  assert.throws(() =>
    decryptMercadoPagoToken(
      encryptedRefresh,
      GYM_ID + 1,
      "refresh_token"
    )
  );
});

test("callback rejects revoked authorization during storage", async () => {
  databaseResult = [];

  mockProviderResponse(createProviderResponse());

  const res = createResponse();

  await mercadoPagoCallback(
    createCallbackRequest(),
    res
  );

  assert.equal(res.statusCode, 403);

  assert.equal(
    res.body.code,
    "authorization_revoked"
  );

  assert.equal(consumedStates, 1);
  assert.equal(providerCalls, 1);
  assert.equal(databaseCalls, 1);
});

test("callback revalidates authorization in storage query", async () => {
  databaseResult = [
    { tenant_id: String(GYM_ID) },
  ];

  mockProviderResponse(createProviderResponse());

  const res = createResponse();

  await mercadoPagoCallback(
    createCallbackRequest(),
    res
  );

  assert.equal(res.statusCode, 200);

  const query = databaseQueries[0];

  assert.match(query.text, /u\.id\s*=\s*\?/);

  assert.match(
    query.text,
    /u\.session_version\s*=\s*\?/
  );

  assert.match(
    query.text,
    /u\.role\s*=\s*'admin'/
  );

  assert.match(
    query.text,
    /u\.gym_id\s*=\s*\?/
  );

  assert.match(
    query.text,
    /g\.status\s*=\s*'active'/
  );

  assert.match(
    query.text,
    /public\.kivra_gym_module_enabled/
  );

  assert.match(
    query.text,
    /live_mode\s*=\s*EXCLUDED\.live_mode/
  );

  assert.deepEqual(
    query.values.slice(0, 4),
    [27, 0, GYM_ID, oauthGeneration]
  );
});


test("callback accepts TEST token without live_mode and stores sandbox mode", async () => {
  databaseResult = [{ tenant_id: String(GYM_ID) }];
  const data = createProviderResponse();
  delete data.live_mode;
  mockProviderResponse(data);

  const res = createResponse();
  await mercadoPagoCallback(createCallbackRequest(), res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.success, true);
  assert.equal(databaseCalls, 1);
  assert.equal(databaseQueries[0].values[10], false);
  assert.equal(
    decryptMercadoPagoToken(databaseQueries[0].values[5], GYM_ID, "access_token"),
    "TEST-FAKE-ACCESS-TOKEN"
  );
});

test("callback rejects TEST token with contradictory live_mode", async () => {
  mockProviderResponse(createProviderResponse({ live_mode: true }));
  const res = createResponse();
  await mercadoPagoCallback(createCallbackRequest(), res);
  assert.equal(res.statusCode, 502);
  assert.equal(res.body.code, "oauth_token_mode_mismatch");
  assert.equal(databaseCalls, 0);
});


test("callback rejects an unauthorized test seller before storage", async () => {
  sellerVerificationError = new Error("Seller not authorized");
  mockProviderResponse(createProviderResponse());
  const res = createResponse();
  await mercadoPagoCallback(createCallbackRequest(), res);
  assert.equal(res.statusCode, 403);
  assert.equal(res.body.code, "oauth_test_seller_not_authorized");
  assert.deepEqual(sellerVerificationCalls, [{ token: "TEST-FAKE-ACCESS-TOKEN", sellerId: "123456789" }]);
  assert.equal(databaseCalls, 0);
});

test("callback rejects stale OAuth generation during storage", async () => {
  databaseResult = [{ tenant_id: String(GYM_ID) }];
  currentGeneration = oauthGeneration + 1;
  mockProviderResponse(createProviderResponse());
  const res = createResponse();
  await mercadoPagoCallback(createCallbackRequest(), res);
  assert.equal(res.statusCode, 403);
  assert.equal(res.body.code, "authorization_revoked");
  assert.equal(databaseCalls, 1);
  assert.match(databaseQueries[0].text, /g\.mp_oauth_generation\s*=\s*\?/);
  assert.equal(databaseQueries[0].values[3], oauthGeneration);
});

test("callback storage permits unknown legacy mode only for the same seller", async () => {
  databaseResult = [{ tenant_id: String(GYM_ID) }];
  mockProviderResponse(createProviderResponse());
  const res = createResponse();
  await mercadoPagoCallback(createCallbackRequest(), res);
  assert.equal(res.statusCode, 200);
  const query = databaseQueries[0].text;
  assert.match(query, /WHERE tenant_payment_configs\.provider = 'mercadopago'\s+AND tenant_payment_configs\.mp_user_id = EXCLUDED\.mp_user_id\s+AND \(\s*tenant_payment_configs\.live_mode IS NULL\s+OR tenant_payment_configs\.live_mode = EXCLUDED\.live_mode\s*\)/);
  assert.match(query, /FOR UPDATE OF g, u/);
  assert.match(query, /disconnected_at\s*=\s*NULL/);
  assert.match(query, /SET mp_oauth_generation = g\.mp_oauth_generation \+ 1/);
  assert.match(query, /'mercadopago_connected'/);
});

test("callback verifies production seller before storage", async () => {
  process.env.MP_OAUTH_TEST_MODE = "false";

  databaseResult = [{ tenant_id: String(GYM_ID) }];

  mockProviderResponse(
    createProviderResponse({
      access_token: "APP_USR-FAKE-ACCESS-TOKEN",
      live_mode: true,
    })
  );

  const res = createResponse();

  await mercadoPagoCallback(createCallbackRequest(), res);

  assert.equal(res.statusCode, 200);
  assert.equal(databaseCalls, 1);

  assert.deepEqual(sellerVerificationCalls, [
    {
      token: "APP_USR-FAKE-ACCESS-TOKEN",
      sellerId: "123456789",
      mode: "production",
    },
  ]);
});

test("callback rejects unauthorized production seller", async () => {
  process.env.MP_OAUTH_TEST_MODE = "false";

  sellerVerificationError = new Error("Unauthorized seller");

  mockProviderResponse(
    createProviderResponse({
      access_token: "APP_USR-FAKE-ACCESS-TOKEN",
      live_mode: true,
    })
  );

  const res = createResponse();

  await mercadoPagoCallback(createCallbackRequest(), res);

  assert.equal(res.statusCode, 403);
  assert.equal(
    res.body.code,
    "oauth_production_seller_not_authorized"
  );

  assert.equal(sellerVerificationCalls.length, 1);
  assert.equal(databaseCalls, 0);
});