import "server-only";

import { createHash } from "node:crypto";
import { sql } from "@/lib/db";

import {
  SaaSMercadoPagoError,
  getSaaSMercadoPagoConfig,
} from "./config";

import {
  isValidSaaSMPOrderId,
  toSaaSAmountCents,
} from "./client";

export type SaaSMPIncidentType =
  | "duplicate_payment"
  | "amount_mismatch"
  | "currency_mismatch"
  | "seller_mismatch"
  | "application_mismatch"
  | "reference_mismatch"
  | "invoice_not_found"
  | "invoice_not_payable"
  | "payment_method_conflict"
  | "unknown_order"
  | "uncertain_creation"
  | "settlement_failed"
  | "unexpected_payment"
  | "refund_detected"
  | "chargeback_detected";

export interface SaaSMPIncidentInput {
  type: SaaSMPIncidentType;
  invoiceId?: number;
  gymId?: number;
  orderId?: string;
  mpOrderId?: string;
  mpPaymentId?: string;
  externalReference?: string;
  amount?: string;
  errorCode?: string;
  source:
    | "creation"
    | "recovery"
    | "settlement"
    | "webhook"
    | "reconciliation";
}

// ======================================================
// Restrict database operations to DEV
// ======================================================

function assertDevelopmentDatabase(): void {
  let hostname: string;

  try {
    hostname = new URL(
      process.env.DATABASE_URL ?? ""
    ).hostname;
  } catch {
    throw new SaaSMercadoPagoError(
      "SAAS_MP_INVALID_DATABASE",
      "La configuración de la base de datos no es válida."
    );
  }

  if (
    hostname !==
    "ep-cold-night-ahc1wyc1-pooler.c-3.us-east-1.aws.neon.tech"
  ) {
    throw new SaaSMercadoPagoError(
      "SAAS_MP_DATABASE_NOT_ALLOWED",
      "El registro de incidentes solo está permitido en DEV."
    );
  }
}

// ======================================================
// Validate local identifiers
// ======================================================

function isPositiveInteger(value: unknown): boolean {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value > 0 &&
    value <= 2147483647
  );
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value
  );
}

// ======================================================
// Register financial incident
// ======================================================

export async function registerSaaSMPIncident(
  input: SaaSMPIncidentInput
): Promise<string> {
  assertDevelopmentDatabase();

  const config = getSaaSMercadoPagoConfig();

  const invoiceId = input.invoiceId ?? null;
  const gymId = input.gymId ?? null;

  const orderId =
    input.orderId?.toLowerCase() ?? null;

  const mpOrderId = input.mpOrderId ?? null;
  const mpPaymentId = input.mpPaymentId ?? null;

  const externalReference =
    input.externalReference ?? null;

  // Validate invoice and gym context.

  if (
    (invoiceId === null) !== (gymId === null) ||
    (invoiceId !== null &&
      !isPositiveInteger(invoiceId)) ||
    (gymId !== null &&
      !isPositiveInteger(gymId))
  ) {
    throw new SaaSMercadoPagoError(
      "SAAS_MP_INVALID_INCIDENT_CONTEXT",
      "El contexto financiero del incidente no es válido."
    );
  }

  if (
    orderId !== null &&
    (
      !isUuid(orderId) ||
      invoiceId === null ||
      gymId === null
    )
  ) {
    throw new SaaSMercadoPagoError(
      "SAAS_MP_INVALID_INCIDENT_ORDER",
      "La orden local del incidente no es válida."
    );
  }

  // Validate provider identifiers.

  if (
    mpOrderId !== null &&
    !isValidSaaSMPOrderId(mpOrderId)
  ) {
    throw new SaaSMercadoPagoError(
      "SAAS_MP_INVALID_INCIDENT_REMOTE_ORDER",
      "El identificador remoto no es válido."
    );
  }

  if (
    mpPaymentId !== null &&
    !/^[0-9]{1,30}$/.test(mpPaymentId)
  ) {
    throw new SaaSMercadoPagoError(
      "SAAS_MP_INVALID_INCIDENT_PAYMENT",
      "El identificador del pago no es válido."
    );
  }

  if (
    externalReference !== null &&
    (
      externalReference.trim().length === 0 ||
      externalReference.length > 150
    )
  ) {
    throw new SaaSMercadoPagoError(
      "SAAS_MP_INVALID_INCIDENT_REFERENCE",
      "La referencia externa no es válida."
    );
  }

  // Validate monetary evidence.

  let amount: string | null = null;

  if (input.amount !== undefined) {
    const cents = toSaaSAmountCents(input.amount);

    if (cents === null || cents < 0) {
      throw new SaaSMercadoPagoError(
        "SAAS_MP_INVALID_INCIDENT_AMOUNT",
        "El importe del incidente no es válido."
      );
    }

    amount = (cents / 100).toFixed(2);
  }

  // Require identifiable financial evidence.

  if (
    orderId === null &&
    mpOrderId === null &&
    mpPaymentId === null &&
    invoiceId === null
  ) {
    throw new SaaSMercadoPagoError(
      "SAAS_MP_INCIDENT_IDENTITY_REQUIRED",
      "El incidente requiere una identidad financiera."
    );
  }

  // Generate a deterministic incident identity.

  const identity = JSON.stringify([
  "dev",
  config.applicationId,
  config.sellerId,
  input.type,
  invoiceId,
  gymId,
  orderId,
  mpOrderId,
  mpPaymentId,
  externalReference,
  amount,
  amount === null ? null : "ARS",
]);

  const hash = createHash("sha256")
    .update(identity)
    .digest("hex");

  const incidentKey =
    `saas_mp:${input.type}:${hash}`;

  // Store only explicitly permitted metadata.
  // Never store credentials or raw provider responses.

  const details = {
    source: input.source,
    error_code:
      typeof input.errorCode === "string" &&
      /^[A-Z0-9_]{1,100}$/.test(input.errorCode)
        ? input.errorCode
        : null,
  };

  const rows = await sql`
    SELECT public.register_kivra_saas_mp_incident(
      ${input.type}::text,
      ${incidentKey}::text,
      ${config.isTest}::boolean,
      ${invoiceId}::integer,
      ${gymId}::integer,
      ${orderId}::uuid,
      ${mpOrderId}::text,
      ${mpPaymentId}::text,
      ${config.sellerId}::text,
      ${config.applicationId}::text,
      ${externalReference}::text,
      ${amount}::numeric,
      ${amount === null ? null : "ARS"}::text,
      ${JSON.stringify(details)}::jsonb
    )::text AS incident_id
  `;

  const incidentId = rows[0]?.incident_id;

  if (
    typeof incidentId !== "string" ||
    !/^[1-9][0-9]*$/.test(incidentId)
  ) {
    throw new SaaSMercadoPagoError(
      "SAAS_MP_INCIDENT_REGISTRATION_FAILED",
      "No se pudo confirmar el registro del incidente."
    );
  }

  return incidentId;
}