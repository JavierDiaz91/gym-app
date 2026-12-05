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
  isTest: true;
}

export function isSaaSOrdersEnabled(): boolean {
  return process.env.KIVRA_SAAS_ORDERS_ENABLED === "true";
}

export function getSaaSMercadoPagoConfig():
  SaaSMercadoPagoConfig {

  // Production payments are intentionally disabled.

  if (
    process.env.KIVRA_SAAS_ORDERS_TEST_MODE !== "true"
  ) {
    throw new SaaSMercadoPagoError(
      "SAAS_MP_INVALID_MODE",
      "Mercado Pago SaaS solo admite el modo de prueba."
    );
  }

  const accessToken =
    process.env.KIVRA_SAAS_MP_ACCESS_TOKEN?.trim();

  const applicationId =
    process.env.KIVRA_SAAS_MP_APPLICATION_ID?.trim();

  const sellerId =
    process.env.KIVRA_SAAS_MP_SELLER_ID?.trim();

  const publicUrl =
    process.env.KIVRA_PUBLIC_URL?.trim();

  // Validate credentials format.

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
      "La aplicación de Mercado Pago no es válida."
    );
  }

  if (
    !sellerId ||
    !/^[0-9]{1,50}$/.test(sellerId)
  ) {
    throw new SaaSMercadoPagoError(
      "SAAS_MP_INVALID_SELLER",
      "El vendedor de Mercado Pago no es válido."
    );
  }

  // Restrict the new integration to the DEV environment.

  if (
    applicationId !== "1092316834584192" ||
    sellerId !== "3437324738"
  ) {
    throw new SaaSMercadoPagoError(
      "SAAS_MP_TEST_CONTEXT_MISMATCH",
      "Las credenciales no corresponden al contexto DEV."
    );
  }

  let frontendUrl: URL;

  try {
    frontendUrl = new URL(publicUrl ?? "");

    if (
      frontendUrl.origin !==
        "https://kivrasaas-dev.vercel.app" ||
      frontendUrl.username ||
      frontendUrl.password ||
      frontendUrl.pathname !== "/" ||
      frontendUrl.search ||
      frontendUrl.hash
    ) {
      throw new Error("Invalid DEV URL");
    }
  } catch {
    throw new SaaSMercadoPagoError(
      "SAAS_MP_INVALID_FRONTEND",
      "La URL del entorno DEV no es válida."
    );
  }

  return {
    accessToken,
    applicationId,
    sellerId,
    frontendOrigin: frontendUrl.origin,
    isTest: true,
  };
}

export function getSaaSMercadoPagoWebhookSecret(): string {
  const secret =
    process.env.KIVRA_SAAS_MP_WEBHOOK_SECRET?.trim();

  if (!secret) {
    throw new SaaSMercadoPagoError(
      "SAAS_MP_WEBHOOK_NOT_CONFIGURED",
      "La firma del webhook no está configurada."
    );
  }

  return secret;
}