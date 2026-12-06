
const test = require("node:test");
const assert = require("node:assert/strict");

const GYM_ID = 5;
const USER_ID = 22;
const SESSION_VERSION = 2;

let databaseResult;
let databaseError;
let databaseCalls;

const dbPath = require.resolve("../dist/db/neon.js");

require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: {
    sql: async (strings, ...values) => {
      databaseCalls.push({
        text: strings.join("?"),
        values,
      });

      if (databaseError) {
        throw databaseError;
      }

      return [{ result: databaseResult }];
    },
  },
};

const connectionPath = require.resolve(
  "../dist/services/mercadopago-connection.js"
);

require.cache[connectionPath] = {
  id: connectionPath,
  filename: connectionPath,
  loaded: true,
  exports: {
    getMercadoPagoConnectionStatus: async () => {
      throw new Error("Unexpected connection status request");
    },
  },
};

const {
  disconnectMercadoPago,
} = require(
  "../dist/controllers/mercadopago-connection.controller.js"
);

function createRequest(overrides = {}) {
  return {
    auth: {
      userId: USER_ID,
      gymId: GYM_ID,
      role: "admin",
      gymStatus: "active",
      sessionVersion: SESSION_VERSION,
      ...overrides,
    },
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

test.beforeEach(() => {
  databaseResult = "DISCONNECTED";
  databaseError = null;
  databaseCalls = [];
});

// ============================================
// 1. Pending payment preferences
// ============================================

test("returns HTTP 409 for pending preferences", async () => {
  databaseResult = "PENDING_PREFERENCES";

  const res = createResponse();

  await disconnectMercadoPago(createRequest(), res);

  assert.equal(res.statusCode, 409);
  assert.equal(res.body.success, false);
  assert.equal(res.body.code, "PENDING_PREFERENCES");
  assert.ok(res.body.error);
  assert.equal(res.body.status, undefined);
  assert.equal(res.headers["Cache-Control"], "no-store");
  assert.equal(databaseCalls.length, 1);
});

// ============================================
// 2. Pending payment orders
// ============================================

test("preserves HTTP 409 for pending orders", async () => {
  databaseResult = "PENDING_ORDERS";

  const res = createResponse();

  await disconnectMercadoPago(createRequest(), res);

  assert.equal(res.statusCode, 409);
  assert.equal(res.body.success, false);
  assert.equal(res.body.code, "PENDING_ORDERS");
  assert.ok(res.body.error);
  assert.equal(res.body.status, undefined);
});

// ============================================
// 3. Successful disconnection
// ============================================

for (const result of [
  "DISCONNECTED",
  "ALREADY_DISCONNECTED",
  "NOT_CONNECTED",
]) {
  test(`handles ${result} successfully`, async () => {
    databaseResult = result;

    const res = createResponse();

    await disconnectMercadoPago(createRequest(), res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.code, result);
    assert.equal(res.body.status, "not_connected");
  });
}

// ============================================
// 4. Authorization
// ============================================

test("rejects unauthorized roles before querying PostgreSQL", async () => {
  const res = createResponse();

  await disconnectMercadoPago(
    createRequest({ role: "member" }),
    res
  );

  assert.equal(res.statusCode, 403);
  assert.equal(res.body.code, "FORBIDDEN");
  assert.equal(databaseCalls.length, 0);
});

test("rejects inactive gyms", async () => {
  const res = createResponse();

  await disconnectMercadoPago(
    createRequest({ gymStatus: "inactive" }),
    res
  );

  assert.equal(res.statusCode, 403);
  assert.equal(res.body.code, "FORBIDDEN");
  assert.equal(databaseCalls.length, 0);
});

test("preserves database authorization rejection", async () => {
  databaseResult = "FORBIDDEN";

  const res = createResponse();

  await disconnectMercadoPago(createRequest(), res);

  assert.equal(res.statusCode, 403);
  assert.equal(res.body.success, false);
  assert.equal(res.body.code, "FORBIDDEN");
});

// ============================================
// 5. Tenant and session isolation
// ============================================

test("passes authenticated gym, user and session to PostgreSQL", async () => {
  const res = createResponse();

  await disconnectMercadoPago(createRequest(), res);

  assert.equal(databaseCalls.length, 1);

  assert.match(
    databaseCalls[0].text,
    /public\.disconnect_gym_mercadopago\s*\(/
  );

  assert.deepEqual(databaseCalls[0].values, [
    GYM_ID,
    USER_ID,
    SESSION_VERSION,
  ]);
});

// ============================================
// 6. Unexpected errors
// ============================================

test("returns HTTP 500 for unexpected database results", async () => {
  databaseResult = "UNKNOWN_RESULT";

  const res = createResponse();

  await disconnectMercadoPago(createRequest(), res);

  assert.equal(res.statusCode, 500);
  assert.equal(res.body.success, false);
  assert.equal(res.body.code, "MP_DISCONNECT_ERROR");
});

test("handles database failures without exposing sensitive details", async () => {
  databaseError = new Error("PRIVATE_DATABASE_ERROR");

  const res = createResponse();

  await disconnectMercadoPago(createRequest(), res);

  assert.equal(res.statusCode, 500);
  assert.equal(res.body.success, false);
  assert.equal(res.body.code, "MP_DISCONNECT_ERROR");

  assert.ok(
    !JSON.stringify(res.body).includes("PRIVATE_DATABASE_ERROR")
  );
});
