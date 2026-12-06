
const test = require("node:test");
const assert = require("node:assert/strict");

const GYM_ID = 5;
const MEMBER_ID = 1;
const PLAN_ID = 1;
const SUBSCRIPTION_ID = 2;
const SELLER_ID = "3437324738";
const GENERATION = 0;

const originalFetch = global.fetch;
const originalEnv = { ...process.env };

let databaseCalls;
let providerCalls;
let reservations;
let completions;
let reservationResult;
let preferenceContext;
let completionErrorStatus;

// ============================================
// 1. Mock PostgreSQL
// ============================================

const dbPath = require.resolve("../dist/db/neon.js");

require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: {
    sql: async (strings, ...values) => {
      const text = strings.join("?");

      databaseCalls.push({ text, values });

      if (/FROM members m/i.test(text)) {
        return [{
          member_id: MEMBER_ID,
          gym_id: GYM_ID,
          user_id: 22,
          first_name: "Test",
          last_name: "Member",
          email: "member@example.com",
        }];
      }

      if (/FROM public\.tenant_payment_configs/i.test(text)) {
        return [{
          mp_user_id: SELLER_ID,
          disconnected_at: null,
        }];
      }

      if (/FROM membership_plans/i.test(text)) {
        return [{
          id: PLAN_ID,
          name: "Plan Mensual",
          price: 20000,
        }];
      }

      if (/public\.prepare_gym_membership_checkout/i.test(text)) {
        return [{
          subscription_id: SUBSCRIPTION_ID,
        }];
      }

      throw new Error("Unexpected SQL query");
    },
  },
};

// ============================================
// 2. Mock OAuth tokens
// ============================================

const tokenPath = require.resolve(
  "../dist/services/mercadopago-tokens.js"
);

require.cache[tokenPath] = {
  id: tokenPath,
  filename: tokenPath,
  loaded: true,
  exports: {
    MercadoPagoTokenError: class extends Error {},

    getMercadoPagoAccessToken: async (gymId) => {
      assert.equal(gymId, GYM_ID);
      return "FAKE_TEST_ACCESS_TOKEN";
    },
  },
};

// ============================================
// 3. Mock preference operations
// ============================================

const preferencePath = require.resolve(
  "../dist/services/mercadopago-preferences.js"
);

require.cache[preferencePath] = {
  id: preferencePath,
  filename: preferencePath,
  loaded: true,
  exports: {
    getMercadoPagoPreferenceContext: async (gymId) => {
      assert.equal(gymId, GYM_ID);
      return preferenceContext;
    },

    reserveMercadoPagoPreferenceOperation: async (input) => {
      reservations.push(input);
      return reservationResult;
    },

    completeMercadoPagoPreferenceOperation: async (input) => {
      completions.push(input);

      if (input.status === completionErrorStatus) {
        throw new Error("Simulated persistence failure");
      }
    },
  },
};

const {
  createPreference,
} = require("../dist/controllers/mercadopago.controller.js");

// ============================================
// 4. Express request and response
// ============================================

function createRequest() {
  return {
    auth: {
      userId: 22,
      role: "admin",
      gymId: GYM_ID,
      gymStatus: "active",
      sessionVersion: 2,
    },
    body: {
      memberId: MEMBER_ID,
      planId: PLAN_ID,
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

function mockProvider(status, body = {}) {
  global.fetch = async (url, options) => {
    providerCalls.push({ url, options });

    return new Response(JSON.stringify(body), {
      status,
      headers: {
        "Content-Type": "application/json",
      },
    });
  };
}

async function executeCheckout() {
  const res = createResponse();
  await createPreference(createRequest(), res);
  return res;
}

function assertCompletion(status, preferenceId = null) {
  assert.equal(reservations.length, 1);
  assert.equal(completions.length, 1);

  assert.deepEqual(completions[0], {
    operationId: reservations[0].operationId,
    gymId: GYM_ID,
    status,
    preferenceId,
  });
}

// ============================================
// 5. Test setup
// ============================================

test.beforeEach(() => {
  databaseCalls = [];
  providerCalls = [];
  reservations = [];
  completions = [];

  reservationResult = "RESERVED";
  completionErrorStatus = null;

  preferenceContext = {
    gymId: GYM_ID,
    generation: GENERATION,
    sellerId: SELLER_ID,
    disconnected: false,
  };

  for (const key of Object.keys(process.env)) {
    if (key.startsWith("MP_")) {
      delete process.env[key];
    }
  }

  process.env.MP_CHECKOUT_API = "preferences";
  process.env.FRONTEND_URL = "https://kivra.example.com";
  process.env.PUBLIC_URL = "https://api.example.com";

  global.fetch = async () => {
    throw new Error("Unexpected provider request");
  };
});

test.afterEach(() => {
  global.fetch = originalFetch;

  for (const key of Object.keys(process.env)) {
    if (!(key in originalEnv)) {
      delete process.env[key];
    }
  }

  Object.assign(process.env, originalEnv);
});

// ============================================
// 6. Definitive provider rejections
// ============================================

for (const status of [400, 401, 403, 422]) {
  test(`HTTP ${status} completes the operation as failed`, async () => {
    mockProvider(status, {
      message: "Simulated provider rejection",
    });

    const res = await executeCheckout();

    assert.equal(res.statusCode, 502);
    assert.equal(res.body.code, "MP_PREFERENCE_REJECTED");
    assert.equal(providerCalls.length, 1);

    assertCompletion("failed");
  });
}

// ============================================
// 7. Uncertain provider responses
// ============================================

for (const status of [408, 409, 429, 500, 502, 503, 504]) {
  test(`HTTP ${status} preserves the operation for review`, async () => {
    mockProvider(status);

    const res = await executeCheckout();

    assert.equal(res.statusCode, 503);
    assert.equal(
      res.body.code,
      "MP_PREFERENCE_REQUIRES_REVIEW"
    );

    assert.equal(providerCalls.length, 1);
    assertCompletion("requires_review");
  });
}

// ============================================
// 8. Network failures and timeouts
// ============================================

test("network failure requires review", async () => {
  global.fetch = async () => {
    providerCalls.push({});
    throw new TypeError("Simulated network failure");
  };

  const res = await executeCheckout();

  assert.equal(res.statusCode, 503);
  assert.equal(res.body.code, "MP_PREFERENCE_REQUIRES_REVIEW");
  assert.equal(providerCalls.length, 1);

  assertCompletion("requires_review");
});

test("timeout requires review", async () => {
  global.fetch = async () => {
    providerCalls.push({});
    throw new DOMException("Simulated timeout", "TimeoutError");
  };

  const res = await executeCheckout();

  assert.equal(res.statusCode, 503);
  assert.equal(res.body.code, "MP_PREFERENCE_REQUIRES_REVIEW");
  assert.equal(providerCalls.length, 1);

  assertCompletion("requires_review");
});

// ============================================
// 9. Invalid provider responses
// ============================================

test("successful response without preference ID requires review", async () => {
  mockProvider(200, {
    init_point: "https://www.mercadopago.com.ar/checkout",
  });

  const res = await executeCheckout();

  assert.equal(res.statusCode, 503);
  assertCompletion("requires_review");
});

test("preserves known preference ID when checkout URL is missing", async () => {
  mockProvider(200, {
    id: "TEST-PREFERENCE-123",
  });

  const res = await executeCheckout();

  assert.equal(res.statusCode, 503);
  assertCompletion("requires_review", "TEST-PREFERENCE-123");
});

test("rejects insecure checkout URLs", async () => {
  mockProvider(200, {
    id: "TEST-PREFERENCE-123",
    init_point: "http://example.com/checkout",
  });

  const res = await executeCheckout();

  assert.equal(res.statusCode, 503);
  assertCompletion("requires_review", "TEST-PREFERENCE-123");
});

// ============================================
// 10. Successful preference creation
// ============================================

test("valid provider response completes operation as created", async () => {
  const checkoutUrl =
    "https://www.mercadopago.com.ar/checkout";

  mockProvider(201, {
    id: "TEST-PREFERENCE-123",
    init_point: checkoutUrl,
  });

  const res = await executeCheckout();

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.id, "TEST-PREFERENCE-123");
  assert.equal(res.body.checkout_url, checkoutUrl);

  assertCompletion("created", "TEST-PREFERENCE-123");

  assert.equal(providerCalls.length, 1);

  assert.equal(
    providerCalls[0].url,
    "https://api.mercadopago.com/checkout/preferences"
  );

  assert.equal(providerCalls[0].options.method, "POST");

  const payload = JSON.parse(
    providerCalls[0].options.body
  );

  const reference = JSON.parse(
    payload.external_reference
  );

  assert.equal(
    reference.operationId,
    reservations[0].operationId
  );

  assert.equal(reference.subscriptionId, SUBSCRIPTION_ID);
  assert.equal(reference.tenantId, String(GYM_ID));
  assert.equal(reference.quotedAmount, 20000);
});

// ============================================
// 11. Persistence failures
// ============================================

test("failure to persist definitive rejection requires review", async () => {
  completionErrorStatus = "failed";

  mockProvider(401);

  const res = await executeCheckout();

  assert.equal(res.statusCode, 503);
  assert.equal(res.body.code, "MP_PREFERENCE_REQUIRES_REVIEW");

  assert.deepEqual(
    completions.map((item) => item.status),
    ["failed", "requires_review"]
  );

  assert.equal(providerCalls.length, 1);
});

test("failure to persist created preference preserves provider ID", async () => {
  completionErrorStatus = "created";

  mockProvider(201, {
    id: "TEST-PREFERENCE-123",
    init_point: "https://www.mercadopago.com.ar/checkout",
  });

  const res = await executeCheckout();

  assert.equal(res.statusCode, 503);

  assert.deepEqual(
    completions.map((item) => item.status),
    ["created", "requires_review"]
  );

  assert.equal(
    completions[1].preferenceId,
    "TEST-PREFERENCE-123"
  );

  assert.equal(providerCalls.length, 1);
});

// ============================================
// 12. Reservation conflicts
// ============================================

for (const [result, expectedCode] of [
  ["ACCOUNT_DISCONNECTED", "MP_ACCOUNT_DISCONNECTED"],
  ["AUTHORIZATION_CHANGED", "MP_AUTHORIZATION_CHANGED"],
  ["ACCOUNT_CHANGED", "MP_AUTHORIZATION_CHANGED"],
  ["PREFERENCE_PENDING", "MP_PREFERENCE_PENDING"],
]) {
  test(`${result} prevents external preference creation`, async () => {
    reservationResult = result;

    const res = await executeCheckout();

    assert.equal(res.statusCode, 409);
    assert.equal(res.body.code, expectedCode);
    assert.equal(reservations.length, 1);
    assert.equal(providerCalls.length, 0);
    assert.equal(completions.length, 0);
  });
}

test("disconnected preference context prevents reservation", async () => {
  preferenceContext.disconnected = true;

  const res = await executeCheckout();

  assert.equal(res.statusCode, 409);
  assert.equal(res.body.code, "MP_ACCOUNT_DISCONNECTED");
  assert.equal(reservations.length, 0);
  assert.equal(providerCalls.length, 0);
  assert.equal(completions.length, 0);
});
