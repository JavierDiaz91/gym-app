// ======================================================
// Kivra SaaS Mercado Pago Orders reconciliation runner
// DEV only
// ======================================================

const ALLOWED_DATABASE_HOST =
  "ep-cold-night-ahc1wyc1-pooler.c-3.us-east-1.aws.neon.tech";

const ALLOWED_APPLICATION_ID =
  "1092316834584192";

const ALLOWED_SELLER_ID =
  "3437324738";

const ALLOWED_FRONTEND_ORIGIN =
  "https://kivrasaas-dev.vercel.app";

// ======================================================
// Validate environment before importing financial services
// ======================================================

function validateEnvironment(): void {
  const requiredVariables = [
    "DATABASE_URL",
    "KIVRA_SAAS_MP_ACCESS_TOKEN",
    "KIVRA_SAAS_MP_APPLICATION_ID",
    "KIVRA_SAAS_MP_SELLER_ID",
    "KIVRA_PUBLIC_URL",
  ];

  for (const name of requiredVariables) {
    if (!process.env[name]?.trim()) {
      throw new Error(
        `Missing configuration: ${name}`
      );
    }
  }

  const database = new URL(
    process.env.DATABASE_URL!
  );

  if (
    database.hostname !== ALLOWED_DATABASE_HOST ||
    !["postgres:", "postgresql:"].includes(
      database.protocol
    )
  ) {
    throw new Error(
      "Unauthorized DEV database"
    );
  }

  if (
    process.env.KIVRA_SAAS_ORDERS_TEST_MODE !==
    "true"
  ) {
    throw new Error(
      "Mercado Pago test mode is required"
    );
  }

  if (
    process.env.KIVRA_SAAS_MP_APPLICATION_ID !==
    ALLOWED_APPLICATION_ID
  ) {
    throw new Error(
      "Unauthorized Mercado Pago application"
    );
  }

  if (
    process.env.KIVRA_SAAS_MP_SELLER_ID !==
    ALLOWED_SELLER_ID
  ) {
    throw new Error(
      "Unauthorized Mercado Pago seller"
    );
  }

  const frontend = new URL(
    process.env.KIVRA_PUBLIC_URL!
  );

  if (
    frontend.origin !== ALLOWED_FRONTEND_ORIGIN ||
    frontend.username ||
    frontend.password ||
    frontend.pathname !== "/" ||
    frontend.search ||
    frontend.hash
  ) {
    throw new Error(
      "Unauthorized DEV frontend"
    );
  }

  if (
    !process.env.KIVRA_SAAS_MP_ACCESS_TOKEN!
      .trim()
      .startsWith("APP_USR-")
  ) {
    throw new Error(
      "Invalid Mercado Pago credential"
    );
  }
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

  validateEnvironment();

  const batchSize = getBatchSize();

  console.info(
    "[KIVRA SAAS MP] DEV configuration validated",
    {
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