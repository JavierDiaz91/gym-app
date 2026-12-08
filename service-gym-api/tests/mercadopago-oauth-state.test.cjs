const test = require("node:test");
const assert = require("node:assert/strict");
const { createHash, randomBytes } = require("node:crypto");

const dbPath = require.resolve("../dist/db/neon.js");

const GYM_ID = 7;
const USER_ID = 100;
const SESSION_VERSION = 1;

let states;
let queries;
let currentUser;
let currentTime;
let browserBinding;

function sha256(value) {
  return createHash("sha256")
    .update(value, "utf8")
    .digest("hex");
}

function isConsumeQuery(text) {
  return /^\s*WITH authorized_gym AS MATERIALIZED/.test(text) &&
    /UPDATE public\.mercadopago_oauth_states/.test(text);
}

require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: {
    sql: async (strings, ...values) => {
      const text = strings.join("?");

      queries.push({ text, values });

      // Generar una autorizacion.
      if (
        /^\s*WITH authorized_gym AS MATERIALIZED/.test(text) &&
        /INSERT INTO public\.mercadopago_oauth_states/.test(text)
      ) {
        const [
          gymId,
          userId,
          sessionVersion,
          hash,
          browserBindingHash,
          encryptedVerifier,
          expirationMinutes,
        ] = values;

        if (
          currentUser.id !== userId ||
          currentUser.gymId !== gymId ||
          currentUser.sessionVersion !== sessionVersion ||
          currentUser.role !== "admin" ||
          currentUser.gymStatus !== "active" ||
          currentUser.paymentsEnabled !== true
        ) {
          return [];
        }

        states.set(hash, {
          browser_binding_hash: browserBindingHash,
          pkce_verifier_encrypted: encryptedVerifier,
          gym_id: gymId,
          user_id: userId,
          session_version: sessionVersion,
          mp_oauth_generation: currentUser.oauthGeneration,
          expires_at:
            currentTime + expirationMinutes * 60000,
          consumed_at: null,
        });

        return [{ state_hash: hash }];
      }

      // Consumir una autorizacion.
      if (isConsumeQuery(text)) {
        const [
          gymId,
          userId,
          sessionVersion,
          hash,
          browserBindingHash,
        ] = values;
        const state = states.get(hash);

        if (
          !state ||
          state.browser_binding_hash !== browserBindingHash ||
          state.gym_id !== gymId ||
          state.user_id !== userId ||
          state.session_version !== sessionVersion ||
          state.mp_oauth_generation !== currentUser.oauthGeneration ||
          state.consumed_at !== null ||
          state.expires_at <= currentTime ||
          state.user_id !== currentUser.id ||
          state.gym_id !== currentUser.gymId ||
          state.session_version !== currentUser.sessionVersion ||
          currentUser.role !== "admin" ||
          currentUser.gymStatus !== "active" ||
          currentUser.paymentsEnabled !== true
        ) {
          return [];
        }

        state.consumed_at = currentTime;

        return [{ ...state }];
      }

      // Eliminar autorizaciones antiguas.
      if (/^\s*DELETE FROM/.test(text)) {
        const deleted = [];

        for (const [hash, state] of states) {
          if (
            state.expires_at <
            currentTime - 86400000
          ) {
            states.delete(hash);
            deleted.push({ state_hash: hash });
          }
        }

        return deleted;
      }

      throw new Error("Unexpected SQL query");
    },
  },
};

const {
  createMercadoPagoOAuthState,
  consumeMercadoPagoOAuthState: consumeState,
  generateMercadoPagoBrowserBinding,
  generateMercadoPagoPkceChallenge,
  cleanupMercadoPagoOAuthStates,
} = require("../dist/services/mercadopago-oauth-state.js");

test.beforeEach(() => {
  process.env.MP_TOKEN_ENCRYPTION_KEY =
    randomBytes(32).toString("hex");

  states = new Map();
  queries = [];
  currentTime = Date.now();

  browserBinding =
    generateMercadoPagoBrowserBinding();

  currentUser = {
    id: USER_ID,
    gymId: GYM_ID,
    sessionVersion: SESSION_VERSION,
    role: "admin",
    gymStatus: "active",
    paymentsEnabled: true,
    oauthGeneration: 0,
  };
});

test.afterEach(() => {
  delete process.env.MP_TOKEN_ENCRYPTION_KEY;
});

function consumeMercadoPagoOAuthState(state, binding, context = {
  gymId: GYM_ID,
  userId: USER_ID,
  sessionVersion: SESSION_VERSION,
}) {
  return consumeState(state, binding, context);
}

async function createState(overrides = {}) {
  const result = await createMercadoPagoOAuthState({
    gymId: GYM_ID,
    userId: USER_ID,
    sessionVersion: SESSION_VERSION,
    browserBinding,
    ...overrides,
  });

  return result.state;
}

// Pruebas originales de OAuth.

test("generates a valid random OAuth state", async () => {
  const state = await createState();

  assert.match(state, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(Buffer.from(state, "base64url").length, 32);
});

test("generates unique OAuth states", async () => {
  const first = await createState();
  const second = await createState();

  assert.notEqual(first, second);
});

test("stores only the SHA-256 hash", async () => {
  const state = await createState();
  const hash = sha256(state);

  assert.equal(states.has(state), false);
  assert.equal(states.has(hash), true);
  assert.equal(hash.length, 64);
});

test("expires OAuth states after ten minutes", async () => {
  await createState();

  const stored = [...states.values()][0];

  assert.equal(
    stored.expires_at - currentTime,
    600000
  );
});

test("consumes a valid OAuth state", async () => {
  const state = await createState();

  const result = await consumeMercadoPagoOAuthState(
    state,
    browserBinding
  );

  assert.deepEqual(result, {
    gymId: GYM_ID,
    userId: USER_ID,
    sessionVersion: SESSION_VERSION,
    codeVerifier: result.codeVerifier,
    oauthGeneration: 0,
  });

  assert.match(result.codeVerifier, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(Buffer.from(result.codeVerifier, "base64url").length, 32);
});

test("rejects reused OAuth states", async () => {
  const state = await createState();

  await consumeMercadoPagoOAuthState(
    state,
    browserBinding
  );

  await assert.rejects(
    () => consumeMercadoPagoOAuthState(
      state,
      browserBinding
    ),
    { code: "OAUTH_STATE_REJECTED" }
  );
});

test("rejects expired OAuth states", async () => {
  const state = await createState();

  currentTime += 600000;

  await assert.rejects(
    () => consumeMercadoPagoOAuthState(
      state,
      browserBinding
    ),
    { code: "OAUTH_STATE_REJECTED" }
  );
});

test("rejects manipulated OAuth states", async () => {
  const state = await createState();

  const manipulated =
    (state[0] === "A" ? "B" : "A") +
    state.slice(1);

  await assert.rejects(
    () => consumeMercadoPagoOAuthState(
      manipulated,
      browserBinding
    ),
    { code: "OAUTH_STATE_REJECTED" }
  );
});

test("rejects malformed OAuth states", async () => {
  for (const value of [
    null,
    undefined,
    123,
    "",
    "invalid-state",
  ]) {
    await assert.rejects(
      () => consumeMercadoPagoOAuthState(
        value,
        browserBinding
      ),
      { code: "INVALID_OAUTH_STATE" }
    );
  }

  assert.equal(queries.length, 0);
});

test("rejects revoked administrator sessions", async () => {
  const state = await createState();

  currentUser.sessionVersion++;

  await assert.rejects(
    () => consumeMercadoPagoOAuthState(
      state,
      browserBinding
    ),
    { code: "OAUTH_STATE_REJECTED" }
  );
});

test("rejects administrator gym changes", async () => {
  const state = await createState();

  currentUser.gymId = 5;

  await assert.rejects(
    () => consumeMercadoPagoOAuthState(
      state,
      browserBinding
    ),
    { code: "OAUTH_STATE_REJECTED" }
  );
});

test("rejects administrator role changes", async () => {
  const state = await createState();

  currentUser.role = "trainer";

  await assert.rejects(
    () => consumeMercadoPagoOAuthState(
      state,
      browserBinding
    ),
    { code: "OAUTH_STATE_REJECTED" }
  );
});

test("prevents linking another gym account", async () => {
  await assert.rejects(
    () => createState({ gymId: 5 }),
    { code: "OAUTH_NOT_AUTHORIZED" }
  );
});

test("rejects unauthorized user roles", async () => {
  for (const role of [
    "member",
    "trainer",
    "superadmin",
  ]) {
    currentUser.role = role;

    await assert.rejects(
      () => createState(),
      { code: "OAUTH_NOT_AUTHORIZED" }
    );
  }
});

test("rejects invalid authorization contexts", async () => {
  for (const overrides of [
    { gymId: 0 },
    { gymId: -1 },
    { userId: 0 },
    { userId: 1.5 },
    { sessionVersion: -1 },
    { sessionVersion: NaN },
  ]) {
    await assert.rejects(
      () => createState(overrides),
      { code: "INVALID_OAUTH_CONTEXT" }
    );
  }

  assert.equal(queries.length, 0);
});

test("cleans expired states without deleting valid states", async () => {
  await createState();

  currentTime += 86400000 + 600001;

  const validState = await createState();

  const deleted =
    await cleanupMercadoPagoOAuthStates();

  assert.equal(deleted, 1);
  assert.equal(states.size, 1);

  const result = await consumeMercadoPagoOAuthState(
    validState,
    browserBinding
  );

  assert.equal(result.gymId, GYM_ID);
});

test("rejects OAuth creation for suspended gyms", async () => {
  currentUser.gymStatus = "suspended";

  await assert.rejects(
    () => createState(),
    { code: "OAUTH_NOT_AUTHORIZED" }
  );

  assert.equal(states.size, 0);
});

test("rejects OAuth consumption for suspended gyms", async () => {
  const state = await createState();

  currentUser.gymStatus = "suspended";

  await assert.rejects(
    () => consumeMercadoPagoOAuthState(
      state,
      browserBinding
    ),
    { code: "OAUTH_STATE_REJECTED" }
  );
});

test("requires active gym in OAuth creation SQL", async () => {
  await createState();

  assert.match(
    queries[0].text,
    /AND\s+g\.status\s*=\s*'active'/
  );
});

test("requires active gym in OAuth consumption SQL", async () => {
  const state = await createState();

  await consumeMercadoPagoOAuthState(
    state,
    browserBinding
  );

  const updateQuery = queries.find(
    (query) => isConsumeQuery(query.text)
  );

  assert.ok(updateQuery);

  assert.match(
    updateQuery.text,
    /AND\s+g\.status\s*=\s*'active'/
  );
});

// Nuevas pruebas de vinculacion del navegador.

test("generates a valid random browser binding", () => {
  const binding =
    generateMercadoPagoBrowserBinding();

  assert.match(binding, /^[A-Za-z0-9_-]{43}$/);

  assert.equal(
    Buffer.from(binding, "base64url").length,
    32
  );
});

test("generates unique browser bindings", () => {
  const first =
    generateMercadoPagoBrowserBinding();

  const second =
    generateMercadoPagoBrowserBinding();

  assert.notEqual(first, second);
});

test("stores only the browser binding hash", async () => {
  const state = await createState();

  const stored = states.get(sha256(state));

  assert.ok(stored);

  assert.equal(
    stored.browser_binding_hash,
    sha256(browserBinding)
  );

  assert.notEqual(
    stored.browser_binding_hash,
    browserBinding
  );

  assert.equal(
    stored.browser_binding_hash.length,
    64
  );

  assert.equal(
    queries[0].values.includes(browserBinding),
    false
  );
});

test("rejects invalid browser bindings during creation", async () => {
  for (const value of [
    null,
    undefined,
    123,
    "",
    "invalid-binding",
  ]) {
    await assert.rejects(
      () => createState({
        browserBinding: value,
      }),
      { code: "INVALID_BROWSER_BINDING" }
    );
  }

  assert.equal(queries.length, 0);
});

test("rejects missing browser binding during consumption", async () => {
  const state = await createState();

  await assert.rejects(
    () => consumeMercadoPagoOAuthState(state),
    { code: "INVALID_BROWSER_BINDING" }
  );

  assert.equal(queries.length, 1);
});

test("rejects malformed browser bindings during consumption", async () => {
  const state = await createState();

  for (const value of [
    null,
    123,
    "",
    "invalid-binding",
  ]) {
    await assert.rejects(
      () => consumeMercadoPagoOAuthState(
        state,
        value
      ),
      { code: "INVALID_BROWSER_BINDING" }
    );
  }

  assert.equal(queries.length, 1);
});

test("rejects OAuth state from another browser", async () => {
  const state = await createState();

  const otherBrowser =
    generateMercadoPagoBrowserBinding();

  await assert.rejects(
    () => consumeMercadoPagoOAuthState(
      state,
      otherBrowser
    ),
    { code: "OAUTH_STATE_REJECTED" }
  );
});

test("rejects manipulated browser bindings", async () => {
  const state = await createState();

  const manipulated =
    (browserBinding[0] === "A" ? "B" : "A") +
    browserBinding.slice(1);

  await assert.rejects(
    () => consumeMercadoPagoOAuthState(
      state,
      manipulated
    ),
    { code: "OAUTH_STATE_REJECTED" }
  );
});

test("wrong browser does not consume a legitimate OAuth state", async () => {
  const state = await createState();

  const otherBrowser =
    generateMercadoPagoBrowserBinding();

  await assert.rejects(
    () => consumeMercadoPagoOAuthState(
      state,
      otherBrowser
    ),
    { code: "OAUTH_STATE_REJECTED" }
  );

  const stored = states.get(sha256(state));

  assert.equal(stored.consumed_at, null);

  const result = await consumeMercadoPagoOAuthState(
    state,
    browserBinding
  );

  assert.equal(result.gymId, GYM_ID);
  assert.equal(stored.consumed_at, currentTime);
});

test("requires browser binding hash in OAuth creation SQL", async () => {
  await createState();

  assert.match(
    queries[0].text,
    /browser_binding_hash/
  );

  assert.equal(
    queries[0].values[4],
    sha256(browserBinding)
  );
});

test("requires browser binding hash in OAuth consumption SQL", async () => {
  const state = await createState();

  await consumeMercadoPagoOAuthState(
    state,
    browserBinding
  );

  const updateQuery = queries.find(
    (query) => isConsumeQuery(query.text)
  );

  assert.ok(updateQuery);

  assert.match(
    updateQuery.text,
    /AND\s+s\.browser_binding_hash\s*=\s*\?/
  );

  assert.equal(
    updateQuery.values[4],
    sha256(browserBinding)
  );
});

// Contexto autenticado: los intentos incorrectos no consumen el estado.
for (const [field, value] of [
  ["gymId", GYM_ID + 1],
  ["userId", USER_ID + 1],
  ["sessionVersion", SESSION_VERSION + 1],
]) {
  test(`rejects mismatched ${field} without consuming OAuth state`, async () => {
    const state = await createState();
    const context = {
      gymId: GYM_ID,
      userId: USER_ID,
      sessionVersion: SESSION_VERSION,
      [field]: value,
    };
    await assert.rejects(
      () => consumeState(state, browserBinding, context),
      { code: "OAUTH_STATE_REJECTED" }
    );
    assert.equal(states.get(sha256(state)).consumed_at, null);
    await consumeMercadoPagoOAuthState(state, browserBinding);
    assert.equal(states.get(sha256(state)).consumed_at, currentTime);
  });
}

test("requires authenticated context in OAuth consumption SQL", async () => {
  const state = await createState();
  await consumeMercadoPagoOAuthState(state, browserBinding);
  const query = queries.find(q => isConsumeQuery(q.text));
  assert.ok(query);
  assert.match(query.text, /WHERE\s+g\.id\s*=\s*\?/);
  assert.match(query.text, /AND\s+s\.gym_id\s*=\s*a\.gym_id/);
  assert.match(query.text, /AND\s+u\.id\s*=\s*\?/);
  assert.match(query.text, /AND\s+s\.user_id\s*=\s*a\.user_id/);
  assert.match(query.text, /AND\s+u\.session_version\s*=\s*\?/);
  assert.match(query.text, /AND\s+s\.session_version\s*=\s*a\.session_version/);
  assert.deepEqual(query.values, [GYM_ID, USER_ID, SESSION_VERSION, sha256(state), sha256(browserBinding)]);
});

test("rejects invalid consumption context before querying SQL", async () => {
  const state = await createState();
  await assert.rejects(
    () => consumeState(state, browserBinding, { gymId: 0, userId: USER_ID, sessionVersion: SESSION_VERSION }),
    { code: "INVALID_OAUTH_CONTEXT" }
  );
  assert.equal(queries.length, 1);
});


// Seguridad del modulo de pagos durante OAuth.

test("rejects OAuth creation when payments module is disabled", async () => {
  currentUser.paymentsEnabled = false;

  await assert.rejects(
    () => createState(),
    { code: "OAUTH_NOT_AUTHORIZED" }
  );

  assert.equal(states.size, 0);
});

test("rejects OAuth consumption when payments module is disabled", async () => {
  const state = await createState();

  currentUser.paymentsEnabled = false;

  await assert.rejects(
    () => consumeMercadoPagoOAuthState(
      state,
      browserBinding
    ),
    { code: "OAUTH_STATE_REJECTED" }
  );
});

test("disabled payments module does not consume OAuth state", async () => {
  const state = await createState();

  currentUser.paymentsEnabled = false;

  await assert.rejects(
    () => consumeMercadoPagoOAuthState(
      state,
      browserBinding
    ),
    { code: "OAUTH_STATE_REJECTED" }
  );

  const stored = states.get(sha256(state));

  assert.ok(stored);
  assert.equal(stored.consumed_at, null);
});

test("allows valid OAuth after payments module is enabled again", async () => {
  const state = await createState();

  currentUser.paymentsEnabled = false;

  await assert.rejects(
    () => consumeMercadoPagoOAuthState(
      state,
      browserBinding
    ),
    { code: "OAUTH_STATE_REJECTED" }
  );

  currentUser.paymentsEnabled = true;

  const result = await consumeMercadoPagoOAuthState(
    state,
    browserBinding
  );

  assert.equal(result.gymId, GYM_ID);
  assert.equal(result.userId, USER_ID);
  assert.equal(
    result.sessionVersion,
    SESSION_VERSION
  );

  assert.equal(
    states.get(sha256(state)).consumed_at,
    currentTime
  );
});

test("requires enabled payments module in OAuth creation SQL", async () => {
  await createState();

  assert.match(
    queries[0].text,
    /AND\s+public\.kivra_gym_module_enabled\(\s*g\.id,\s*'payments'::text,\s*'admin'::text\s*\)\s*=\s*true/
  );
});

test("requires enabled payments module in OAuth consumption SQL", async () => {
  const state = await createState();

  await consumeMercadoPagoOAuthState(
    state,
    browserBinding
  );

  const updateQuery = queries.find(
    query => isConsumeQuery(query.text)
  );

  assert.ok(updateQuery);

  assert.match(
    updateQuery.text,
    /AND\s+public\.kivra_gym_module_enabled\(\s*g\.id,\s*'payments'::text,\s*'admin'::text\s*\)\s*=\s*true/
  );
});


// ======================================================
// Seguridad OAuth PKCE - Kivra SaaS
// ======================================================

function createPkceState() {
  return createMercadoPagoOAuthState({
    gymId: GYM_ID,
    userId: USER_ID,
    sessionVersion: SESSION_VERSION,
    browserBinding,
  });
}

test("PKCE generates the correct S256 challenge", () => {
  const verifier =
    "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";

  const expected =
    "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";

  assert.equal(
    generateMercadoPagoPkceChallenge(verifier),
    expected
  );
});

test("PKCE rejects invalid verifiers", () => {
  for (const verifier of [
    null,
    undefined,
    "",
    "invalid-verifier",
    "A".repeat(42),
    "A".repeat(44),
    "!".repeat(43),
  ]) {
    assert.throws(
      () => generateMercadoPagoPkceChallenge(verifier),
      { code: "INVALID_PKCE_VERIFIER" }
    );
  }
});

test("PKCE creation does not expose the verifier", async () => {
  const result = await createPkceState();

  assert.deepEqual(
    Object.keys(result).sort(),
    ["codeChallenge", "state"]
  );

  assert.match(
    result.codeChallenge,
    /^[A-Za-z0-9_-]{43}$/
  );
});

test("PKCE stores an encrypted verifier", async () => {
  const created = await createPkceState();
  const stored = states.get(sha256(created.state));

  assert.ok(stored);
  assert.match(
    stored.pkce_verifier_encrypted,
    /^v1:/
  );

  const consumed = await consumeMercadoPagoOAuthState(
    created.state,
    browserBinding
  );

  assert.notEqual(
    stored.pkce_verifier_encrypted,
    consumed.codeVerifier
  );

  assert.equal(
    queries[0].values.includes(consumed.codeVerifier),
    false
  );

  const expectedChallenge = createHash("sha256")
    .update(consumed.codeVerifier, "ascii")
    .digest("base64url");

  assert.equal(
    created.codeChallenge,
    expectedChallenge
  );
});

test("PKCE generates independent challenges", async () => {
  const first = await createPkceState();
  const second = await createPkceState();

  assert.notEqual(first.state, second.state);

  assert.notEqual(
    first.codeChallenge,
    second.codeChallenge
  );
});

test("PKCE rejects tampered encrypted verifiers", async () => {
  const created = await createPkceState();
  const stored = states.get(sha256(created.state));

  const encrypted = stored.pkce_verifier_encrypted;

  stored.pkce_verifier_encrypted =
    encrypted.slice(0, -1) +
    (encrypted.endsWith("0") ? "1" : "0");

  await assert.rejects(
    () => consumeMercadoPagoOAuthState(
      created.state,
      browserBinding
    ),
    { code: "PKCE_VERIFIER_REJECTED" }
  );

  assert.equal(stored.consumed_at, currentTime);

  await assert.rejects(
    () => consumeMercadoPagoOAuthState(
      created.state,
      browserBinding
    ),
    { code: "OAUTH_STATE_REJECTED" }
  );
});

test("PKCE allows only one concurrent OAuth consumption", async () => {
  const created = await createPkceState();

  const results = await Promise.allSettled([
    consumeMercadoPagoOAuthState(
      created.state,
      browserBinding
    ),
    consumeMercadoPagoOAuthState(
      created.state,
      browserBinding
    ),
  ]);

  const fulfilled = results.filter(
    result => result.status === "fulfilled"
  );

  const rejected = results.filter(
    result => result.status === "rejected"
  );

  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);

  assert.equal(
    rejected[0].reason.code,
    "OAUTH_STATE_REJECTED"
  );

  assert.equal(
    generateMercadoPagoPkceChallenge(
      fulfilled[0].value.codeVerifier
    ),
    created.codeChallenge
  );
});


// OAuth generation regression tests.
test("rejects OAuth states from a previous generation without consuming them", async () => {
  const state = await createState();
  currentUser.oauthGeneration++;
  await assert.rejects(
    () => consumeMercadoPagoOAuthState(state, browserBinding),
    { code: "OAUTH_STATE_REJECTED" }
  );
  assert.equal(states.get(sha256(state)).consumed_at, null);
});

test("accepts a fresh OAuth state after generation changes", async () => {
  currentUser.oauthGeneration = 2;
  const state = await createState();
  assert.equal(states.get(sha256(state)).mp_oauth_generation, 2);
  const result = await consumeMercadoPagoOAuthState(state, browserBinding);
  assert.equal(result.oauthGeneration, 2);
});

test("requires generation matching and gym locking in OAuth SQL", async () => {
  const state = await createState();
  await consumeMercadoPagoOAuthState(state, browserBinding);
  assert.match(queries[0].text, /g\.mp_oauth_generation/);
  assert.match(queries[0].text, /FOR UPDATE OF g/);
  const query = queries.find(q => isConsumeQuery(q.text));
  assert.ok(query);
  assert.match(query.text, /FOR UPDATE OF g/);
  assert.match(query.text, /s\.mp_oauth_generation\s*=\s*a\.mp_oauth_generation/);
});
