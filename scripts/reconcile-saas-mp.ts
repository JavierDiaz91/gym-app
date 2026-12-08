
// ======================================================
// Kivra SaaS Mercado Pago Orders reconciliation runner
// Explicit DEV and PROD environment isolation
// ======================================================

const AUTHORIZED_CONTEXTS = {
  development: {
    isTest: true,
    databaseHosts: [
      "ep-cold-night-ahc1wyc1.c-3.us-east-1.aws.neon.tech",
      "ep-cold-night-ahc1wyc1-pooler.c-3.us-east-1.aws.neon.tech",
    ],
    applicationId: "1092316834584192",
    sellerId: "3437324738",
    frontendOrigin:
      "https://kivrasaas-dev.vercel.app",
  },

  production: {
    isTest: false,
    databaseHosts: [
      "ep-damp-recipe-ah8rktyk.c-3.us-east-1.aws.neon.tech",
      "ep-damp-recipe-ah8rktyk-pooler.c-3.us-east-1.aws.neon.tech",
    ],
    applicationId: "2662716748694306",
    sellerId: "168739289",
    frontendOrigin:
      "https://kivrasaas.vercel.app",
  },
} as const;

type ReconciliationEnvironment =
  keyof typeof AUTHORIZED_CONTEXTS;

// ======================================================
// Validate environment before importing financial services
// ======================================================

function validateEnvironment(): ReconciliationEnvironment {
  const environment =
    process.env.KIVRA_SAAS_RECONCILIATION_ENVIRONMENT;

  if (
    environment !== "development" &&
    environment !== "production"
  ) {
    throw new Error(
      "Invalid reconciliation environment"
    );
  }

  const context =
    AUTHORIZED_CONTEXTS[environment];

  const requiredVariables = [
    "DATABASE_URL",
    "KIVRA_SAAS_MP_ACCESS_TOKEN",
    "KIVRA_SAAS_MP_APPLICATION_ID",
    "KIVRA_SAAS_MP_SELLER_ID",
    "KIVRA_PUBLIC_URL",
    "KIVRA_SAAS_ORDERS_TEST_MODE",
  ];

  for (const name of requiredVariables) {
    if (!process.env[name]?.trim()) {
      throw new Error(
        `Missing configuration: ${name}`
      );
    }
  }

  // ====================================================
  // Validate database connection
  // ====================================================

  const database = new URL(
    process.env.DATABASE_URL!
  );

  const allowedHosts: readonly string[] =
    context.databaseHosts;

  const allowedParameters = new Set([
    "sslmode",
    "channel_binding",
  ]);

  const parameterNames = Array.from(
    database.searchParams.keys()
  );

  if (
    !allowedHosts.includes(database.hostname) ||
    !["postgres:", "postgresql:"].includes(
      database.protocol
    ) ||
    database.pathname !== "/neondb" ||
    !database.username ||
    !database.password ||
    (
      database.port !== "" &&
      database.port !== "5432"
    ) ||
    database.hash !== "" ||
    database.searchParams.get("sslmode") !==
      "require" ||
    parameterNames.some(
      (name) => !allowedParameters.has(name)
    ) ||
    new Set(parameterNames).size !==
      parameterNames.length
  ) {
    throw new Error(
      "Unauthorized reconciliation database"
    );
  }

  const channelBinding =
    database.searchParams.get("channel_binding");

  if (
    channelBinding !== null &&
    channelBinding !== "require"
  ) {
    throw new Error(
      "Invalid database channel binding"
    );
  }

  // ====================================================
  // Validate Mercado Pago environment
  // ====================================================

  const expectedTestMode =
    context.isTest ? "true" : "false";

  if (
    process.env.KIVRA_SAAS_ORDERS_TEST_MODE !==
    expectedTestMode
  ) {
    throw new Error(
      "Mercado Pago environment mismatch"
    );
  }

  if (
    process.env.KIVRA_SAAS_MP_APPLICATION_ID !==
    context.applicationId
  ) {
    throw new Error(
      "Unauthorized Mercado Pago application"
    );
  }

  if (
    process.env.KIVRA_SAAS_MP_SELLER_ID !==
    context.sellerId
  ) {
    throw new Error(
      "Unauthorized Mercado Pago seller"
    );
  }

  // ====================================================
  // Validate frontend origin
  // ====================================================

  const frontend = new URL(
    process.env.KIVRA_PUBLIC_URL!
  );

  if (
    frontend.origin !== context.frontendOrigin ||
    frontend.username ||
    frontend.password ||
    frontend.pathname !== "/" ||
    frontend.search ||
    frontend.hash
  ) {
    throw new Error(
      "Unauthorized reconciliation frontend"
    );
  }

  // ====================================================
  // Validate credential format
  // ====================================================

  if (
    !process.env.KIVRA_SAAS_MP_ACCESS_TOKEN!
      .trim()
      .startsWith("APP_USR-")
  ) {
    throw new Error(
      "Invalid Mercado Pago credential"
    );
  }

  return environment;
}

// ======================================================
// Validate batch size
// ======================================================

function getBatchSize(): number {
  const raw =
    process.env
      .KIVRA_SAAS_ORDERS_RECONCILIATION_BATCH_SIZE ??
    "20";

  if (!/^[0-9]+$/.test(raw)) {
    throw new Error(
      "Invalid reconciliation batch size"
    );
  }

  const batchSize = Number(raw);

  if (
    !Number.isSafeInteger(batchSize) ||
    batchSize < 1 ||
    batchSize > 20
  ) {
    throw new Error(
      "Reconciliation batch size must be between 1 and 20"
    );
  }

  return batchSize;
}

// ======================================================
// Main execution
// ======================================================

async function main(): Promise<void> {
  const startedAt = Date.now();

  console.info(
    "[KIVRA SAAS MP] Reconciliation runner started"
  );

  // Do not import database or payment services
  // when reconciliation is disabled.

  if (
    process.env
      .KIVRA_SAAS_ORDERS_RECONCILIATION_ENABLED !==
    "true"
  ) {
    console.info(
      "[KIVRA SAAS MP] Reconciliation disabled"
    );

    return;
  }

  const environment = validateEnvironment();

  const batchSize = getBatchSize();

  console.info(
    "[KIVRA SAAS MP] Configuration validated",
    {
      environment,
      batchSize,
    }
  );

  // Import only after environment validation.

  const {
    reconcileSaaSMercadoPagoOrders,
  } = await import(
    "../lib/saas-mercadopago/reconciliation"
  );

  const result =
    await reconcileSaaSMercadoPagoOrders(
      batchSize
    );

  console.info(
    "[KIVRA SAAS MP] Reconciliation finished",
    {
      environment,
      ...result,
      durationMs: Date.now() - startedAt,
    }
  );

  // Report operational failures to GitHub Actions.

  if (result.failed > 0) {
    process.exitCode = 1;
  }
}

// ======================================================
// Safe error handling
// ======================================================

main().catch(() => {
  console.error(
    "[KIVRA SAAS MP] Reconciliation runner failed"
  );

  process.exitCode = 1;
});
