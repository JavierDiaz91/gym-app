import "server-only";

import {
  SaaSMercadoPagoError,
  type SaaSMercadoPagoConfig,
} from "./config";

const MP_API_URL = "https://api.mercadopago.com";
const MP_TIMEOUT_MS = 15000;

type JsonObject = Record<string, unknown>;

// ======================================================
// Validate JSON objects
// ======================================================

function isJsonObject(value: unknown): value is JsonObject {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value)
  );
}

// ======================================================
// Validate Mercado Pago identifiers
// ======================================================

export function isValidSaaSMPOrderId(
  value: unknown
): value is string {
  return (
    typeof value === "string" &&
    /^ORDTST[A-Z0-9]{1,94}$/.test(value)
  );
}

// ======================================================
// Validate checkout URL
// ======================================================

export function isValidSaaSCheckoutUrl(
  checkoutUrl: string,
  mpOrderId: string
): boolean {
  if (!isValidSaaSMPOrderId(mpOrderId)) {
    return false;
  }

  try {
    const url = new URL(checkoutUrl);

    const orderIds =
      url.searchParams.getAll("order_id");

    return (
      url.protocol === "https:" &&
      url.hostname === "www.mercadopago.com.ar" &&
      url.port === "" &&
      !url.username &&
      !url.password &&
      !url.hash &&
      url.pathname === "/checkout/v1/redirect" &&
      orderIds.length === 1 &&
      orderIds[0] === mpOrderId
    );
  } catch {
    return false;
  }
}

// ======================================================
// Convert monetary values to exact integer cents
// ======================================================

export function toSaaSAmountCents(
  value: unknown
): number | null {
  if (
    typeof value !== "string" &&
    typeof value !== "number"
  ) {
    return null;
  }

  const text = String(value);

  if (!/^\d{1,10}(\.\d{1,2})?$/.test(text)) {
    return null;
  }

  const [whole, fraction = ""] = text.split(".");

  const cents =
    Number(whole) * 100 +
    Number(fraction.padEnd(2, "0"));

  return Number.isSafeInteger(cents)
    ? cents
    : null;
}

// ======================================================
// Internal HTTP client
// ======================================================

async function requestMercadoPago(
  config: SaaSMercadoPagoConfig,
  path: string,
  method: "GET" | "POST",
  payload?: JsonObject,
  idempotencyKey?: string
): Promise<JsonObject> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${config.accessToken}`,
    Accept: "application/json",
  };

  if (method === "POST") {
    headers["Content-Type"] = "application/json";

    if (
      !idempotencyKey ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        idempotencyKey
      ) ||
      !payload
    ) {
      throw new SaaSMercadoPagoError(
        "SAAS_MP_INVALID_REQUEST",
        "La solicitud de creación no es válida."
      );
    }

    headers["X-Idempotency-Key"] =
      idempotencyKey;
  }

  let response: Response;

  try {
    response = await fetch(
      `${MP_API_URL}${path}`,
      {
        method,
        headers,
        body:
          method === "POST"
            ? JSON.stringify(payload)
            : undefined,
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(MP_TIMEOUT_MS),
      }
    );
  } catch {
    throw new SaaSMercadoPagoError(
      "SAAS_MP_NETWORK_ERROR",
      "No se pudo confirmar la comunicación con Mercado Pago."
    );
  }

  if (!response.ok) {
    console.warn("[SAAS MP HTTP ERROR]", {
      method,
      httpStatus: response.status,
    });

    throw new SaaSMercadoPagoError(
      "SAAS_MP_HTTP_ERROR",
      "Mercado Pago no pudo completar la solicitud."
    );
  }

  const data: unknown =
    await response.json().catch(() => null);

  if (!isJsonObject(data)) {
    throw new SaaSMercadoPagoError(
      "SAAS_MP_INVALID_RESPONSE",
      "La respuesta de Mercado Pago no es válida."
    );
  }

  return data;
}

// ======================================================
// Verify seller account
// ======================================================

export async function verifySaaSMercadoPagoAccount(
  config: SaaSMercadoPagoConfig
): Promise<void> {
  const account = await requestMercadoPago(
    config,
    "/users/me",
    "GET"
  );

  if (String(account.id ?? "") !== config.sellerId) {
    throw new SaaSMercadoPagoError(
      "SAAS_MP_ACCOUNT_MISMATCH",
      "La credencial no corresponde al vendedor configurado."
    );
  }
}

// ======================================================
// Retrieve authoritative order
// ======================================================

export async function getSaaSMercadoPagoOrder(
  config: SaaSMercadoPagoConfig,
  mpOrderId: string
): Promise<JsonObject> {
  if (!isValidSaaSMPOrderId(mpOrderId)) {
    throw new SaaSMercadoPagoError(
      "SAAS_MP_INVALID_ORDER_ID",
      "El identificador de la orden no es válido."
    );
  }

  const order = await requestMercadoPago(
    config,
    `/v1/orders/${encodeURIComponent(mpOrderId)}`,
    "GET"
  );

  if (order.id !== mpOrderId) {
    throw new SaaSMercadoPagoError(
      "SAAS_MP_ORDER_ID_MISMATCH",
      "La orden recibida no coincide con la solicitada."
    );
  }

  return order;
}

// ======================================================
// Create remote order
// ======================================================

export async function createSaaSMercadoPagoRemoteOrder(
  config: SaaSMercadoPagoConfig,
  payload: JsonObject,
  idempotencyKey: string
): Promise<string> {
  const order = await requestMercadoPago(
    config,
    "/v1/orders",
    "POST",
    payload,
    idempotencyKey
  );

  if (!isValidSaaSMPOrderId(order.id)) {
    throw new SaaSMercadoPagoError(
      "SAAS_MP_INVALID_CREATED_ORDER",
      "No se pudo confirmar una orden de prueba válida."
    );
  }

  return order.id;
}

// ======================================================
// Validate remote financial context
// ======================================================

export function validateSaaSRemoteOrderContext(
  config: SaaSMercadoPagoConfig,
  order: JsonObject,
  expected: {
    mpOrderId: string;
    externalReference: string;
    amount: string;
  }
): void {
  const integrationData =
    order.integration_data;

  const expectedCents =
    toSaaSAmountCents(expected.amount);

  const remoteCents =
    toSaaSAmountCents(order.total_amount);

  if (
    !isValidSaaSMPOrderId(expected.mpOrderId) ||
    order.id !== expected.mpOrderId ||
    String(order.user_id ?? "") !== config.sellerId ||
    !isJsonObject(integrationData) ||
    String(integrationData.application_id ?? "") !==
      config.applicationId ||
    order.external_reference !==
      expected.externalReference ||
    order.type !== "online" ||
    order.currency !== "ARS" ||
    expectedCents === null ||
    expectedCents <= 0 ||
    remoteCents !== expectedCents
  ) {
    throw new SaaSMercadoPagoError(
      "SAAS_MP_ORDER_CONTEXT_MISMATCH",
      "La orden remota no coincide con el contexto financiero local."
    );
  }
}

// ======================================================
// Verify whether checkout can be reused
// ======================================================

function isZeroOrAbsent(value: unknown): boolean {
  return (
    value == null ||
    toSaaSAmountCents(value) === 0
  );
}

export function isSaaSOrderAvailableForCheckout(
  order: JsonObject
): boolean {
  if (!isZeroOrAbsent(order.total_paid_amount)) {
    return false;
  }

  const transactions = order.transactions;

  if (
    transactions != null &&
    !isJsonObject(transactions)
  ) {
    return false;
  }

  const payments = isJsonObject(transactions)
    ? transactions.payments
    : undefined;

  if (order.status === "created") {
    return (
      payments == null ||
      (
        Array.isArray(payments) &&
        payments.length === 0
      )
    );
  }

  return (
    order.status === "action_required" &&
    order.status_detail === "waiting_retry" &&
    Array.isArray(payments) &&
    payments.length > 0 &&
    payments.every(
      (payment: unknown) =>
        isJsonObject(payment) &&
        payment.status === "failed" &&
        isZeroOrAbsent(payment.paid_amount)
    )
  );
}