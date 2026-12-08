import "server-only";

import { sql } from "@/lib/db";

import {
  getSaaSMercadoPagoConfig,
  SaaSMercadoPagoError,
} from "./config";

import {
  verifySaaSMercadoPagoAccount,
  getSaaSMercadoPagoOrder,
  validateSaaSRemoteOrderContext,
  isValidSaaSMPOrderId,
  isValidSaaSCheckoutUrl,
  isSaaSOrderAvailableForCheckout,
  toSaaSAmountCents,
} from "./client";

import {
  registerSaaSMPIncident,
  normalizeSaaSMPIncidentAccountId,
  type SaaSMPIncidentInput,
  type SaaSMPIncidentType,
} from "./incidents";

// ======================================================
// Recovery result
// ======================================================

export type SaaSOrderRecoveryStatus =
  | "recovered"
  | "ready_for_settlement"
  | "already_processed"
  | "pending"
  | "requires_review"
  | "not_found";

export interface SaaSOrderRecoveryResult {
  status: SaaSOrderRecoveryStatus;
  localOrderId: string;
  mpOrderId?: string;
  errorCode?: string;
}

// ======================================================
// Validate local order identifier
// ======================================================

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value
  );
}

// ======================================================
// Validate JSON object
// ======================================================

function isJsonObject(
  value: unknown
): value is Record<string, unknown> {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value)
  );
}

// ======================================================
// Recover an existing order
// Never create a new remote order
// ======================================================

export async function recoverSaaSMercadoPagoOrder(
  localOrderId: string
): Promise<SaaSOrderRecoveryResult> {
  if (!isUuid(localOrderId)) {
    throw new SaaSMercadoPagoError(
      "SAAS_MP_INVALID_LOCAL_ORDER",
      "El identificador de la orden local no es válido."
    );
  }

  localOrderId = localOrderId.toLowerCase();

  const config = getSaaSMercadoPagoConfig();

  // ====================================================
  // Retrieve local financial context
  // ====================================================

  const [order] = await sql`
    SELECT
      o.*,
      i.status AS invoice_status,
      i.amount AS invoice_amount
    FROM public.saas_mp_orders o
    INNER JOIN public.saas_invoices i
      ON i.id = o.invoice_id
     AND i.gym_id = o.gym_id
    WHERE o.id = ${localOrderId}::uuid
    LIMIT 1
  `;

  if (!order) {
    return {
      status: "not_found",
      localOrderId,
    };
  }

  const invoiceId = Number(order.invoice_id);
  const gymId = Number(order.gym_id);

  const mpOrderId = isValidSaaSMPOrderId(
    order.mp_order_id,
    config.isTest
  )
    ? order.mp_order_id
    : undefined;

  const externalReference = String(
    order.external_reference
  );

  // ====================================================
  // Validate local configuration
  // ====================================================

  if (
    order.is_test !== config.isTest ||
    String(order.mp_seller_id) !== config.sellerId ||
    String(order.mp_application_id) !==
      config.applicationId ||
    order.currency !== "ARS"
  ) {
    throw new SaaSMercadoPagoError(
      "SAAS_MP_LOCAL_CONTEXT_MISMATCH",
      "La orden no corresponde al ambiente autorizado."
    );
  }

  const amountCents = toSaaSAmountCents(
    order.amount
  );

  if (
    amountCents === null ||
    amountCents <= 0
  ) {
    throw new SaaSMercadoPagoError(
      "SAAS_MP_INVALID_LOCAL_AMOUNT",
      "El importe local de la orden no es válido."
    );
  }

  const amount = (amountCents / 100).toFixed(2);

  // ====================================================
  // Register an incident and preserve the local order
  // ====================================================

  async function requireReview(
    type: SaaSMPIncidentType,
    errorCode: string,
    evidence?: Pick<SaaSMPIncidentInput, "mpSellerId" | "mpApplicationId">
  ): Promise<SaaSOrderRecoveryResult> {
    await registerSaaSMPIncident({
      type,
      invoiceId,
      gymId,
      orderId: localOrderId,
      mpOrderId,
      externalReference,
      amount,
      errorCode,
      source: "recovery",
      ...evidence,
    });

    // Lock invoice before modifying the order.

    await sql`
      WITH locked_invoice AS MATERIALIZED (
        SELECT id, gym_id
        FROM public.saas_invoices
        WHERE id = ${invoiceId}::integer
          AND gym_id = ${gymId}::integer
        FOR UPDATE
      )
      UPDATE public.saas_mp_orders o
      SET
        status = 'requires_review',
        last_error_code = ${errorCode},
        creation_lock_id = NULL,
        creation_lock_until = NULL,
        updated_at = NOW()
      FROM locked_invoice i
      WHERE o.id = ${localOrderId}::uuid
        AND o.invoice_id = i.id
        AND o.gym_id = i.gym_id
        AND o.payment_id IS NULL
        AND o.is_test = ${config.isTest}::boolean
        AND o.mp_seller_id = ${config.sellerId}::text
        AND o.mp_application_id = ${config.applicationId}::text
        AND o.status IN (
          'created',
          'requires_review'
        )
    `;

    return {
      status: "requires_review",
      localOrderId,
      mpOrderId,
      errorCode,
    };
  }

  // ====================================================
  // Preserve processed orders
  // ====================================================

  if (order.status === "processed") {
    return {
      status: "already_processed",
      localOrderId,
      mpOrderId,
    };
  }

  // ====================================================
  // Do not interrupt an active creation
  // ====================================================

  if (order.status === "creating") {
    return {
      status: "pending",
      localOrderId,
      mpOrderId,
    };
  }

  if (
    order.status !== "created" &&
    order.status !== "requires_review"
  ) {
    return {
      status: "requires_review",
      localOrderId,
      mpOrderId,
      errorCode: "SAAS_MP_UNSUPPORTED_LOCAL_STATUS",
    };
  }

  // ====================================================
  // Unknown remote identity
  // Never retry POST /v1/orders
  // ====================================================

  if (!mpOrderId) {
    return requireReview(
      "uncertain_creation",
      "SAAS_MP_REMOTE_ORDER_ID_MISSING"
    );
  }

  // ====================================================
  // Validate invoice context
  // ====================================================

  if (
    order.invoice_status !== "pending" &&
    order.invoice_status !== "overdue"
  ) {
    return requireReview(
      "invoice_not_payable",
      "SAAS_MP_INVOICE_NOT_PAYABLE"
    );
  }

  if (
    toSaaSAmountCents(order.invoice_amount) !==
    amountCents
  ) {
    return requireReview(
      "amount_mismatch",
      "SAAS_MP_LOCAL_INVOICE_AMOUNT_MISMATCH"
    );
  }

  // ====================================================
  // Retrieve authoritative Mercado Pago order
  // ====================================================

  await verifySaaSMercadoPagoAccount(config);

  const remote = await getSaaSMercadoPagoOrder(
    config,
    mpOrderId
  );

  // ====================================================
  // Identify financial context mismatches
  // ====================================================

  if (
    String(remote.user_id ?? "") !== config.sellerId
  ) {
    return requireReview(
      "seller_mismatch",
      "SAAS_MP_REMOTE_SELLER_MISMATCH",
      {
        mpSellerId: normalizeSaaSMPIncidentAccountId(remote.user_id),
        mpApplicationId: normalizeSaaSMPIncidentAccountId(
          isJsonObject(remote.integration_data)
            ? remote.integration_data.application_id : undefined
        ),
      }
    );
  }

  if (
    !isJsonObject(remote.integration_data) ||
    String(
      remote.integration_data.application_id ?? ""
    ) !== config.applicationId
  ) {
    return requireReview(
      "application_mismatch",
      "SAAS_MP_REMOTE_APPLICATION_MISMATCH",
      {
        mpSellerId: normalizeSaaSMPIncidentAccountId(remote.user_id),
        mpApplicationId: normalizeSaaSMPIncidentAccountId(
          isJsonObject(remote.integration_data)
            ? remote.integration_data.application_id : undefined
        ),
      }
    );
  }

  if (
    remote.external_reference !== externalReference
  ) {
    return requireReview(
      "reference_mismatch",
      "SAAS_MP_REMOTE_REFERENCE_MISMATCH"
    );
  }

  if (remote.currency !== "ARS") {
    return requireReview(
      "currency_mismatch",
      "SAAS_MP_REMOTE_CURRENCY_MISMATCH"
    );
  }

  if (
    toSaaSAmountCents(remote.total_amount) !==
    amountCents
  ) {
    return requireReview(
      "amount_mismatch",
      "SAAS_MP_REMOTE_AMOUNT_MISMATCH"
    );
  }

  try {
    validateSaaSRemoteOrderContext(
      config,
      remote,
      {
        mpOrderId,
        externalReference,
        amount,
      }
    );
  } catch (error) {
    if (!(error instanceof SaaSMercadoPagoError)) {
      throw error;
    }

    return requireReview(
      "unexpected_payment",
      error.code
    );
  }

  // ====================================================
  // Detect orders ready for settlement
  // No financial accreditation in this service
  // ====================================================

  if (
    remote.status === "processed" &&
    remote.status_detail === "accredited"
  ) {
    return {
      status: "ready_for_settlement",
      localOrderId,
      mpOrderId,
    };
  }

  // ====================================================
  // Pending provider processing
  // ====================================================

  if (
    remote.status === "processing" ||
    remote.status === "in_process"
  ) {
    return {
      status: "pending",
      localOrderId,
      mpOrderId,
    };
  }

  // ====================================================
  // Validate checkout availability
  // ====================================================

  if (!isSaaSOrderAvailableForCheckout(remote)) {
    return requireReview(
      "unexpected_payment",
      "SAAS_MP_ORDER_NOT_AVAILABLE"
    );
  }

  const checkoutUrl = remote.checkout_url;

  if (
    typeof checkoutUrl !== "string" ||
    !isValidSaaSCheckoutUrl(
      checkoutUrl,
      mpOrderId,
      config.isTest
    )
  ) {
    return requireReview(
      "uncertain_creation",
      "SAAS_MP_INVALID_RECOVERY_CHECKOUT_URL"
    );
  }

  if (
    order.checkout_url !== null &&
    order.checkout_url !== checkoutUrl
  ) {
    return requireReview(
      "uncertain_creation",
      "SAAS_MP_CHECKOUT_URL_MISMATCH"
    );
  }

  const remoteStatus = String(remote.status);

  const remoteStatusDetail =
    remote.status_detail === "waiting_retry"
      ? "waiting_retry"
      : null;

  // ====================================================
  // Recover local order
  // Lock invoice before updating the order
  // ====================================================

  const [recovered] = await sql`
    WITH locked_invoice AS MATERIALIZED (
      SELECT id, gym_id, amount, status
      FROM public.saas_invoices
      WHERE id = ${invoiceId}::integer
        AND gym_id = ${gymId}::integer
      FOR UPDATE
    )
    UPDATE public.saas_mp_orders o
    SET
      status = 'created',
      checkout_url = COALESCE(
        o.checkout_url,
        ${checkoutUrl}
      ),
      mp_status = ${remoteStatus},
      mp_status_detail = ${remoteStatusDetail},
      creation_lock_id = NULL,
      creation_lock_until = NULL,
      last_error_code = NULL,
      updated_at = NOW()
    FROM locked_invoice i
    WHERE o.id = ${localOrderId}::uuid
      AND o.invoice_id = i.id
      AND o.gym_id = i.gym_id
      AND o.status IN (
        'created',
        'requires_review'
      )
      AND o.mp_order_id = ${mpOrderId}
      AND o.payment_id IS NULL
      AND o.is_test = ${config.isTest}::boolean
      AND o.mp_seller_id = ${config.sellerId}::text
      AND o.mp_application_id = ${config.applicationId}::text
      AND o.amount = i.amount
      AND i.status IN ('pending', 'overdue')
      AND (
        o.checkout_url IS NULL
        OR o.checkout_url = ${checkoutUrl}
      )
      AND (
        o.mp_status IS DISTINCT FROM 'action_required'
        OR ${remoteStatus} = 'action_required'
      )
      AND (
        o.creation_lock_until IS NULL
        OR o.creation_lock_until <= NOW()
      )
    RETURNING o.id
  `;

  if (!recovered) {
    return {
      status: "pending",
      localOrderId,
      mpOrderId,
      errorCode: "SAAS_MP_RECOVERY_STATE_CHANGED",
    };
  }

  console.info("[SAAS MP ORDER RECOVERED]", {
    localOrderId,
    mpOrderId,
    invoiceId,
    gymId,
  });

  return {
    status: "recovered",
    localOrderId,
    mpOrderId,
  };
}
