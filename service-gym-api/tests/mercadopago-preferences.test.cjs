
const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");

const dbPath = require.resolve("../dist/db/neon.js");

const GYM_ID = 5;
const MEMBER_ID = 1;
const PLAN_ID = 1;
const SUBSCRIPTION_ID = 2;
const SELLER_ID = "3437324738";
const GENERATION = 0;

let queries;
let contextRows;
let reservationRows;
let completionRows;
let databaseError;

// Mock de PostgreSQL.
require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: {
    sql: async (strings, ...values) => {
      const text = strings.join("?");

      queries.push({ text, values });

      if (databaseError) {
        throw databaseError;
      }

      if (
        /public\.reserve_mp_preference_operation\s*\(/.test(text)
      ) {
        return reservationRows;
      }

      if (
        /public\.complete_mp_preference_operation\s*\(/.test(text)
      ) {
        return completionRows;
      }

      if (
        /FROM public\.gyms g/.test(text) &&
        /LEFT JOIN public\.tenant_payment_configs/.test(text)
      ) {
        return contextRows;
      }

      throw new Error("Unexpected SQL query");
    },
  },
};

const {
  getMercadoPagoPreferenceContext,
  reserveMercadoPagoPreferenceOperation,
  completeMercadoPagoPreferenceOperation,
} = require("../dist/services/mercadopago-preferences.js");

function reservationInput(overrides = {}) {
  const operationId = randomUUID();

  return {
    operationId,
    gymId: GYM_ID,
    memberId: MEMBER_ID,
    planId: PLAN_ID,
    subscriptionId: SUBSCRIPTION_ID,
    expectedGeneration: GENERATION,
    expectedSellerId: SELLER_ID,
    useTestCredentials: false,
    externalReference: JSON.stringify({
      tenantId: String(GYM_ID),
      memberId: MEMBER_ID,
      planId: PLAN_ID,
      subscriptionId: SUBSCRIPTION_ID,
      operationId,
    }),
    ...overrides,
  };
}

function completionInput(overrides = {}) {
  return {
    operationId: randomUUID(),
    gymId: GYM_ID,
    status: "created",
    preferenceId: "TEST-PREFERENCE-123",
    ...overrides,
  };
}

test.beforeEach(() => {
  queries = [];
  databaseError = null;

  contextRows = [
    {
      gym_id: GYM_ID,
      mp_oauth_generation: GENERATION,
      mp_user_id: SELLER_ID,
      disconnected_at: null,
    },
  ];

  reservationRows = [
    { result: "RESERVED" },
  ];

  completionRows = [
    { result: "UPDATED" },
  ];
});

// =====================================================
// 1. Contexto OAuth
// =====================================================

test("returns the current OAuth preference context", async () => {
  const result =
    await getMercadoPagoPreferenceContext(GYM_ID);

  assert.deepEqual(result, {
    gymId: GYM_ID,
    generation: GENERATION,
    sellerId: SELLER_ID,
    disconnected: false,
  });

  assert.equal(queries.length, 1);
  assert.deepEqual(queries[0].values, [GYM_ID]);

  assert.match(
    queries[0].text,
    /g\.status\s*=\s*'active'/
  );

  assert.match(
    queries[0].text,
    /c\.provider\s*=\s*'mercadopago'/
  );
});

test("rejects invalid gym IDs without querying PostgreSQL", async () => {
  for (const id of [
    0,
    -1,
    1.5,
    NaN,
    Infinity,
    2147483648,
  ]) {
    assert.equal(
      await getMercadoPagoPreferenceContext(id),
      null
    );
  }

  assert.equal(queries.length, 0);
});

test("returns null when the gym does not exist", async () => {
  contextRows = [];

  assert.equal(
    await getMercadoPagoPreferenceContext(GYM_ID),
    null
  );
});

test("rejects ambiguous gym configurations", async () => {
  contextRows.push({ ...contextRows[0] });

  assert.equal(
    await getMercadoPagoPreferenceContext(GYM_ID),
    null
  );
});

test("identifies locally disconnected accounts", async () => {
  contextRows[0].disconnected_at =
    new Date().toISOString();

  const result =
    await getMercadoPagoPreferenceContext(GYM_ID);

  assert.equal(result.disconnected, true);
});

test("supports gyms without an OAuth configuration", async () => {
  contextRows[0].mp_user_id = null;

  const result =
    await getMercadoPagoPreferenceContext(GYM_ID);

  assert.equal(result.sellerId, null);
  assert.equal(result.disconnected, false);
});

test("rejects invalid OAuth generations", async () => {
  for (const generation of [
    -1,
    1.5,
    "invalid",
    2147483648,
  ]) {
    contextRows[0].mp_oauth_generation = generation;

    await assert.rejects(
      getMercadoPagoPreferenceContext(GYM_ID),
      /Invalid Mercado Pago OAuth generation/
    );
  }
});

test("propagates context database failures", async () => {
  databaseError = new Error("Database unavailable");

  await assert.rejects(
    getMercadoPagoPreferenceContext(GYM_ID),
    /Database unavailable/
  );
});

// =====================================================
// 2. Reserva de operaciones
// =====================================================

test("reserves a preference with the exact SQL arguments", async () => {
  const input = reservationInput();

  const result =
    await reserveMercadoPagoPreferenceOperation(input);

  assert.equal(result, "RESERVED");
  assert.equal(queries.length, 1);

  assert.deepEqual(queries[0].values, [
    input.operationId,
    input.gymId,
    input.memberId,
    input.planId,
    input.subscriptionId,
    input.expectedGeneration,
    input.expectedSellerId,
    input.useTestCredentials,
    input.externalReference,
  ]);
});

test("rejects malformed operation UUIDs", async () => {
  const result =
    await reserveMercadoPagoPreferenceOperation(
      reservationInput({
        operationId: "invalid-uuid",
      })
    );

  assert.equal(result, "INVALID_CONTEXT");
  assert.equal(queries.length, 0);
});

test("rejects invalid checkout identifiers", async () => {
  for (const field of [
    "gymId",
    "memberId",
    "planId",
    "subscriptionId",
  ]) {
    for (const value of [
      0,
      -1,
      1.5,
      2147483648,
    ]) {
      const result =
        await reserveMercadoPagoPreferenceOperation(
          reservationInput({
            [field]: value,
          })
        );

      assert.equal(result, "INVALID_CONTEXT");
    }
  }

  assert.equal(queries.length, 0);
});

test("rejects invalid expected generations", async () => {
  for (const generation of [
    -1,
    1.5,
    NaN,
    2147483648,
  ]) {
    const result =
      await reserveMercadoPagoPreferenceOperation(
        reservationInput({
          expectedGeneration: generation,
        })
      );

    assert.equal(result, "INVALID_CONTEXT");
  }

  assert.equal(queries.length, 0);
});

test("rejects empty external references", async () => {
  for (const reference of ["", "   ", null]) {
    const result =
      await reserveMercadoPagoPreferenceOperation(
        reservationInput({
          externalReference: reference,
        })
      );

    assert.equal(result, "INVALID_CONTEXT");
  }

  assert.equal(queries.length, 0);
});

test("rejects invalid test credential flags", async () => {
  const result =
    await reserveMercadoPagoPreferenceOperation(
      reservationInput({
        useTestCredentials: "true",
      })
    );

  assert.equal(result, "INVALID_CONTEXT");
  assert.equal(queries.length, 0);
});

test("requires a valid seller for OAuth credentials", async () => {
  for (const sellerId of [
    null,
    "",
    "invalid-seller",
  ]) {
    const result =
      await reserveMercadoPagoPreferenceOperation(
        reservationInput({
          expectedSellerId: sellerId,
        })
      );

    assert.equal(result, "ACCOUNT_NOT_CONNECTED");
  }

  assert.equal(queries.length, 0);
});

test("supports test credentials without an OAuth seller", async () => {
  const result =
    await reserveMercadoPagoPreferenceOperation(
      reservationInput({
        expectedSellerId: null,
        useTestCredentials: true,
      })
    );

  assert.equal(result, "RESERVED");
  assert.equal(queries[0].values[6], null);
  assert.equal(queries[0].values[7], true);
});

for (const expectedResult of [
  "INVALID_CONTEXT",
  "INVALID_GYM",
  "AUTHORIZATION_CHANGED",
  "ACCOUNT_DISCONNECTED",
  "ACCOUNT_NOT_CONNECTED",
  "ACCOUNT_CHANGED",
  "INVALID_CHECKOUT_CONTEXT",
  "PREFERENCE_PENDING",
]) {
  test(
    `propagates reservation result ${expectedResult}`,
    async () => {
      reservationRows = [
        { result: expectedResult },
      ];

      const result =
        await reserveMercadoPagoPreferenceOperation(
          reservationInput()
        );

      assert.equal(result, expectedResult);
    }
  );
}

test("rejects unknown reservation results", async () => {
  reservationRows = [
    { result: "UNKNOWN_RESULT" },
  ];

  await assert.rejects(
    reserveMercadoPagoPreferenceOperation(
      reservationInput()
    ),
    /Unexpected Mercado Pago preference reservation result/
  );
});

test("rejects missing reservation results", async () => {
  reservationRows = [];

  await assert.rejects(
    reserveMercadoPagoPreferenceOperation(
      reservationInput()
    ),
    /Unexpected Mercado Pago preference reservation result/
  );
});

test("rejects multiple reservation results", async () => {
  reservationRows = [
    { result: "RESERVED" },
    { result: "RESERVED" },
  ];

  await assert.rejects(
    reserveMercadoPagoPreferenceOperation(
      reservationInput()
    ),
    /Unexpected Mercado Pago preference reservation result/
  );
});

test("propagates reservation database failures", async () => {
  databaseError = new Error("Database unavailable");

  await assert.rejects(
    reserveMercadoPagoPreferenceOperation(
      reservationInput()
    ),
    /Database unavailable/
  );
});

// =====================================================
// 3. Finalizacion de operaciones
// =====================================================

test("completes a created preference with exact SQL arguments", async () => {
  const input = completionInput();

  await completeMercadoPagoPreferenceOperation(input);

  assert.equal(queries.length, 1);

  assert.deepEqual(queries[0].values, [
    input.operationId,
    input.gymId,
    "created",
    input.preferenceId,
  ]);
});

test("records confirmed preference failures", async () => {
  const input = completionInput({
    status: "failed",
    preferenceId: null,
  });

  await completeMercadoPagoPreferenceOperation(input);

  assert.deepEqual(queries[0].values, [
    input.operationId,
    GYM_ID,
    "failed",
    null,
  ]);
});

test("records uncertain operations for review", async () => {
  const input = completionInput({
    status: "requires_review",
    preferenceId: null,
  });

  await completeMercadoPagoPreferenceOperation(input);

  assert.deepEqual(queries[0].values, [
    input.operationId,
    GYM_ID,
    "requires_review",
    null,
  ]);
});

test("preserves a known preference ID for review", async () => {
  const input = completionInput({
    status: "requires_review",
    preferenceId: "KNOWN-PREFERENCE-ID",
  });

  await completeMercadoPagoPreferenceOperation(input);

  assert.equal(
    queries[0].values[3],
    "KNOWN-PREFERENCE-ID"
  );
});

test("rejects invalid completion UUIDs", async () => {
  await assert.rejects(
    completeMercadoPagoPreferenceOperation(
      completionInput({
        operationId: "invalid",
      })
    ),
    /Invalid Mercado Pago preference operation/
  );

  assert.equal(queries.length, 0);
});

test("rejects invalid completion gym IDs", async () => {
  await assert.rejects(
    completeMercadoPagoPreferenceOperation(
      completionInput({
        gymId: -1,
      })
    ),
    /Invalid Mercado Pago preference operation/
  );

  assert.equal(queries.length, 0);
});

test("rejects unsupported completion statuses", async () => {
  await assert.rejects(
    completeMercadoPagoPreferenceOperation(
      completionInput({
        status: "creating",
      })
    ),
    /Invalid Mercado Pago preference status/
  );

  assert.equal(queries.length, 0);
});

test("requires a preference ID for created operations", async () => {
  for (const preferenceId of [null, "", "   "]) {
    await assert.rejects(
      completeMercadoPagoPreferenceOperation(
        completionInput({ preferenceId })
      ),
      /Missing Mercado Pago preference ID/
    );
  }

  assert.equal(queries.length, 0);
});

test("rejects preference IDs for confirmed failures", async () => {
  await assert.rejects(
    completeMercadoPagoPreferenceOperation(
      completionInput({
        status: "failed",
        preferenceId: "UNEXPECTED-ID",
      })
    ),
    /Unexpected Mercado Pago preference ID/
  );

  assert.equal(queries.length, 0);
});

for (const result of [
  "OPERATION_NOT_AVAILABLE",
  "INVALID_STATUS",
  "INVALID_PREFERENCE_ID",
  "UNKNOWN_RESULT",
]) {
  test(
    `rejects unsuccessful completion result ${result}`,
    async () => {
      completionRows = [{ result }];

      await assert.rejects(
        completeMercadoPagoPreferenceOperation(
          completionInput()
        ),
        /Mercado Pago preference operation could not be completed/
      );
    }
  );
}

test("rejects missing completion results", async () => {
  completionRows = [];

  await assert.rejects(
    completeMercadoPagoPreferenceOperation(
      completionInput()
    ),
    /Mercado Pago preference operation could not be completed/
  );
});

test("rejects multiple completion results", async () => {
  completionRows = [
    { result: "UPDATED" },
    { result: "UPDATED" },
  ];

  await assert.rejects(
    completeMercadoPagoPreferenceOperation(
      completionInput()
    ),
    /Mercado Pago preference operation could not be completed/
  );
});

test("propagates completion database failures", async () => {
  databaseError = new Error("Database unavailable");

  await assert.rejects(
    completeMercadoPagoPreferenceOperation(
      completionInput()
    ),
    /Database unavailable/
  );
});
