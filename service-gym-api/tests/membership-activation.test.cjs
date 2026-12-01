const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const dbPath = path.resolve(
  __dirname,
  "../dist/db/neon.js"
);

const servicePath = path.resolve(
  __dirname,
  "../dist/services/membership.service.js"
);

let lastQuery;

require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: {
    sql: async (strings, ...values) => {
      lastQuery = {
        text: strings.join("?"),
        values,
      };

      return [];
    },
  },
};

const {
  updateGymPlan,
  deleteGymPlan,
  activateFlexibleGymPlan,
} = require(servicePath);

function getActivationGuardValue() {
  const index = lastQuery.text.indexOf(
    "?::boolean = false",
    lastQuery.text.indexOf("WHERE id")
  );

  assert.ok(index >= 0);

  const parameterIndex =
    (lastQuery.text.slice(0, index).match(/\?/g) || [])
      .length;

  return lastQuery.values[parameterIndex];
}

test("generic activation protects flexible plans", async () => {
  await updateGymPlan(3, 9, { isActive: true });

  assert.match(
    lastQuery.text,
    /COALESCE\(access_mode, 'monthly'\) NOT IN \('entry_pack', 'fixed_days'\)/
  );

  assert.equal(getActivationGuardValue(), true);
});

test("generic update preserves draft restrictions", async () => {
  await updateGymPlan(3, 9, { isActive: false });

  assert.equal(getActivationGuardValue(), false);

  assert.match(
    lastQuery.text,
    /is_active = false/
  );

  assert.match(
    lastQuery.text,
    /AND NOT EXISTS/
  );
});

test("draft edition does not request activation", async () => {
  await updateGymPlan(3, 9, {
    name: "Nuevo nombre",
  });

  assert.equal(getActivationGuardValue(), false);

  assert.ok(
    lastQuery.values.includes("Nuevo nombre")
  );
});

test("generic update preserves tenant isolation", async () => {
  await updateGymPlan(3, 9, {
    price: 20000,
  });

  assert.match(
    lastQuery.text,
    /WHERE id = \?\s+AND gym_id = \?/
  );

  assert.ok(lastQuery.values.includes(9));
  assert.ok(lastQuery.values.includes(3));
});

test("deletion protects flexible plans with subscriptions", async () => {
  await deleteGymPlan(3, 9);

  assert.match(
    lastQuery.text,
    /SET is_active = false/
  );

  assert.match(
    lastQuery.text,
    /OR NOT EXISTS/
  );

  assert.match(
    lastQuery.text,
    /sub.plan_id = membership_plans.id/
  );
});

test("flexible activation requires feature flag", async () => {
  const previous =
    process.env.ENABLE_FLEXIBLE_PASS_ACTIVATION;

  try {
    process.env.ENABLE_FLEXIBLE_PASS_ACTIVATION = "false";

    await assert.rejects(
      () => activateFlexibleGymPlan(3, 9),
      /Activacion de pases flexibles no habilitada/
    );
  } finally {
    if (previous === undefined) {
      delete process.env.ENABLE_FLEXIBLE_PASS_ACTIVATION;
    } else {
      process.env.ENABLE_FLEXIBLE_PASS_ACTIVATION = previous;
    }
  }
});