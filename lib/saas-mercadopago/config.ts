
import "server-only";

export class SaaSMercadoPagoError extends Error {
  constructor(
    public readonly code: string,
    message: string
  ) {
    super(message);
    this.name = "SaaSMercadoPagoError";
  }
}

export interface SaaSMercadoPagoConfig {
  accessToken: string;
  applicationId: string;
  sellerId: string;
  frontendOrigin: string;
  isTest: boolean;
}

const SAAS_MP_CONTEXTS = {
  development: {
    applicationId: "1092316834584192",
    sellerId: "3437324738",
    frontendOrigin: "https://kivrasaas-dev.vercel.app",
    databaseHosts: [
      "ep-cold-night-ahc1wyc1.c-3.us-east-1.aws.neon.tech",
      "ep-cold-night-ahc1wyc1-pooler.c-3.us-east-1.aws.neon.tech",
    ],
  },
  production: {
    applicationId: "2662716748694306",
    sellerId: "168739289",
    frontendOrigin: "https://kivrasaas.vercel.app",
    databaseHosts: [
      "ep-damp-recipe-ah8rktyk.c-3.us-east-1.aws.neon.tech",
      "ep-damp-recipe-ah8rktyk-pooler.c-3.us-east-1.aws.neon.tech",
    ],
  },
} as const;

// ======================================================
// Explicit environment selection
// ======================================================

export function isSaaSMPTestMode(): boolean {
  const mode = process.env.KIVRA_SAAS_ORDERS_TEST_MODE;

  if (mode !== "true" && mode !== "false") {
    throw new SaaSMercadoPagoError(
      "SAAS_MP_INVALID_MODE",
      "El modo de Mercado Pago SaaS no es valido."
    );
  }

  return mode === "true";
}

function getAuthorizedContext(isTest: boolean) {
  return isTest
    ? SAAS_MP_CONTEXTS.development
    : SAAS_MP_CONTEXTS.production;
}

// ======================================================
// Centralized database validation
// ======================================================

export function assertSaaSMPDatabase(): void {
  const isTest = isSaaSMPTestMode();
  const context = getAuthorizedContext(isTest);

  let databaseUrl: URL;

  try {
    databaseUrl = new URL(
      process.env.DATABASE_URL ?? ""
    );
  } catch {
    throw new SaaSMercadoPagoError(
      "SAAS_MP_INVALID_DATABASE",
      "La conexion a la base de datos no es valida."
    );
  }

  const allowedHosts: readonly string[] =
    context.databaseHosts;

  const allowedParameters = new Set([
    "sslmode",
    "channel_binding",
  ]);

  const parameterNames = Array.from(
    databaseUrl.searchParams.keys()
  );

  if (
    !["postgres:", "postgresql:"].includes(
      databaseUrl.protocol
    ) ||
    !allowedHosts.includes(databaseUrl.hostname) ||
    databaseUrl.pathname !== "/neondb" ||
    !databaseUrl.username ||
    !databaseUrl.password ||
    (databaseUrl.port !== "" &&
      databaseUrl.port !== "5432") ||
    databaseUrl.hash !== "" ||
    databaseUrl.searchParams.get("sslmode") !==
      "require" ||
    parameterNames.some(
      (name) => !allowedParameters.has(name)
    ) ||
    new Set(parameterNames).size !==
      parameterNames.length
  ) {
    throw new SaaSMercadoPagoError(
      "SAAS_MP_DATABASE_NOT_ALLOWED",
      "La base de datos no corresponde al ambiente autorizado."
    );
  }

  const channelBinding =
    databaseUrl.searchParams.get("channel_binding");

  if (
    channelBinding !== null &&
    channelBinding !== "require"
  ) {
    throw new SaaSMercadoPagoError(
      "SAAS_MP_INVALID_DATABASE",
      "La configuracion de seguridad de la conexion no es valida."
    );
  }
}

// ======================================================
// Independent checkout activation
// ======================================================

export function isSaaSOrdersEnabled(): boolean {
  return (
    process.env.KIVRA_SAAS_ORDERS_ENABLED === "true"
  );
}

// ======================================================
// Mercado Pago configuration
// ======================================================

export function getSaaSMercadoPagoConfig():
  SaaSMercadoPagoConfig {

  const isTest = isSaaSMPTestMode();
  const context = getAuthorizedContext(isTest);

  assertSaaSMPDatabase();

  const accessToken =
    process.env.KIVRA_SAAS_MP_ACCESS_TOKEN?.trim();

  const applicationId =
    process.env.KIVRA_SAAS_MP_APPLICATION_ID?.trim();

  const sellerId =
    process.env.KIVRA_SAAS_MP_SELLER_ID?.trim();

  const publicUrl =
    process.env.KIVRA_PUBLIC_URL?.trim();

  // Validate credential format.

  if (
    !accessToken ||
    !accessToken.startsWith("APP_USR-")
  ) {
    throw new SaaSMercadoPagoError(
      "SAAS_MP_INVALID_TOKEN",
      "La credencial de Mercado Pago no es compatible."
    );
  }

  if (
    !applicationId ||
    !/^[0-9]{1,50}$/.test(applicationId)
  ) {
    throw new SaaSMercadoPagoError(
      "SAAS_MP_INVALID_APPLICATION",
      "La aplicacion de Mercado Pago no es valida."
    );
  }

  if (
    !sellerId ||
    !/^[0-9]{1,50}$/.test(sellerId)
  ) {
    throw new SaaSMercadoPagoError(
      "SAAS_MP_INVALID_SELLER",
      "El vendedor de Mercado Pago no es valido."
    );
  }

  // Reject credentials belonging to another environment.

  if (
    applicationId !== context.applicationId ||
    sellerId !== context.sellerId
  ) {
    throw new SaaSMercadoPagoError(
      isTest
        ? "SAAS_MP_TEST_CONTEXT_MISMATCH"
        : "SAAS_MP_PRODUCTION_CONTEXT_MISMATCH",
      "Las credenciales no corresponden al ambiente autorizado."
    );
  }

  // Validate the public frontend URL.

  let frontendUrl: URL;

  try {
    frontendUrl = new URL(publicUrl ?? "");

    if (
      frontendUrl.origin !== context.frontendOrigin ||
      frontendUrl.username ||
      frontendUrl.password ||
      frontendUrl.pathname !== "/" ||
      frontendUrl.search ||
      frontendUrl.hash
    ) {
      throw new Error("Invalid frontend URL");
    }
  } catch {
    throw new SaaSMercadoPagoError(
      "SAAS_MP_INVALID_FRONTEND",
      "La URL no corresponde al ambiente autorizado."
    );
  }

  return {
    accessToken,
    applicationId,
    sellerId,
    frontendOrigin: frontendUrl.origin,
    isTest,
  };
}

// ======================================================
// Webhook secret
// ======================================================

export function getSaaSMercadoPagoWebhookSecret(): string {
  const secret =
    process.env.KIVRA_SAAS_MP_WEBHOOK_SECRET?.trim();

  if (!secret) {
    throw new SaaSMercadoPagoError(
      "SAAS_MP_WEBHOOK_NOT_CONFIGURED",
      "La firma del webhook no esta configurada."
    );
  }

  return secret;
}
