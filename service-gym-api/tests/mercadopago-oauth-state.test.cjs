const test = require("node:test");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");

const dbPath = require.resolve("../dist/db/neon.js");

const GYM_ID = 7;
const USER_ID = 100;
const SESSION_VERSION = 1;

let states;
let queries;
let currentUser;
let currentTime;

require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: {
    sql: async (strings, ...values) => {
      const text = strings.join("?");

      queries.push({ text, values });

      // Generar una autorizacion.
      if (/^\s*INSERT INTO/.test(text)) {
        const [
          hash,
          expirationMinutes,
          gymId,
          userId,
          sessionVersion,
        ] = values;

        if (
          currentUser.id !== userId ||
          currentUser.gymId !== gymId ||
          currentUser.sessionVersion !== sessionVersion ||
          currentUser.role !== "admin" ||
currentUser.gymStatus !== "active"
        ) {
          return [];
        }

        states.set(hash, {
          gym_id: gymId,
          user_id: userId,
          session_version: sessionVersion,
          expires_at:
            currentTime + expirationMinutes * 60000,
          consumed_at: null,
        });

        return [{ state_hash: hash }];
      }

      // Consumir una autorizacion.
      // Consumir una autorizacion.
if (/^\s*UPDATE/.test(text)) {
  const hash = values[0];
  const state = states.get(hash);

  if (
    !state ||
    state.consumed_at !== null ||
    state.expires_at <= currentTime ||
    state.user_id !== currentUser.id ||
    state.gym_id !== currentUser.gymId ||
    state.session_version !==
      currentUser.sessionVersion ||
    currentUser.role !== "admin" ||
    currentUser.gymStatus !== "active"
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
  consumeMercadoPagoOAuthState,
  cleanupMercadoPagoOAuthStates,
} = require("../dist/services/mercadopago-oauth-state.js");

test.beforeEach(() => {
  states = new Map();
  queries = [];
  currentTime = Date.now();

  currentUser = {
  id: USER_ID,
  gymId: GYM_ID,
  sessionVersion: SESSION_VERSION,
  role: "admin",
  gymStatus: "active",
};
});

function createState(overrides = {}) {
  return createMercadoPagoOAuthState({
    gymId: GYM_ID,
    userId: USER_ID,
    sessionVersion: SESSION_VERSION,
    ...overrides,
  });
}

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

  const hash = createHash("sha256")
    .update(state, "utf8")
    .digest("hex");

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

  const result =
    await consumeMercadoPagoOAuthState(state);

  assert.deepEqual(result, {
    gymId: GYM_ID,
    userId: USER_ID,
    sessionVersion: SESSION_VERSION,
  });
});

test("rejects reused OAuth states", async () => {
  const state = await createState();

  await consumeMercadoPagoOAuthState(state);

  await assert.rejects(
    () => consumeMercadoPagoOAuthState(state),
    { code: "OAUTH_STATE_REJECTED" }
  );
});

test("rejects expired OAuth states", async () => {
  const state = await createState();

  currentTime += 600000;

  await assert.rejects(
    () => consumeMercadoPagoOAuthState(state),
    { code: "OAUTH_STATE_REJECTED" }
  );
});

test("rejects manipulated OAuth states", async () => {
  const state = await createState();

  const manipulated =
    (state[0] === "A" ? "B" : "A") +
    state.slice(1);

  await assert.rejects(
    () => consumeMercadoPagoOAuthState(manipulated),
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
      () => consumeMercadoPagoOAuthState(value),
      { code: "INVALID_OAUTH_STATE" }
    );
  }

  assert.equal(queries.length, 0);
});

test("rejects revoked administrator sessions", async () => {
  const state = await createState();

  currentUser.sessionVersion++;

  await assert.rejects(
    () => consumeMercadoPagoOAuthState(state),
    { code: "OAUTH_STATE_REJECTED" }
  );
});

test("rejects administrator gym changes", async () => {
  const state = await createState();

  currentUser.gymId = 5;

  await assert.rejects(
    () => consumeMercadoPagoOAuthState(state),
    { code: "OAUTH_STATE_REJECTED" }
  );
});

test("rejects administrator role changes", async () => {
  const state = await createState();

  currentUser.role = "trainer";

  await assert.rejects(
    () => consumeMercadoPagoOAuthState(state),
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

  const result =
    await consumeMercadoPagoOAuthState(validState);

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
    () => consumeMercadoPagoOAuthState(state),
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

  await consumeMercadoPagoOAuthState(state);

  const updateQuery = queries.find(
    (query) => /^\s*UPDATE/.test(query.text)
  );

  assert.ok(updateQuery);

  assert.match(
    updateQuery.text,
    /AND\s+g\.status\s*=\s*'active'/
  );
});