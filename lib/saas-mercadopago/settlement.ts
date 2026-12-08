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
  toSaaSAmountCents,
} from "./client";

import {
  registerSaaSMPIncident,
  normalizeSaaSMPIncidentAccountId,
  type SaaSMPIncidentInput,
  type SaaSMPIncidentType,
} from "./incidents";

// ======================================================
// Settlement result
// ======================================================

export interface SaaSOrderSettlementResult {
  status:
    | "processed"
    | "pending"
    | "requires_review"
    | "not_found";

  mpOrderId: string;
  localOrderId?: string;
  paymentId?: string;
  errorCode?: string;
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
// Validate Mercado Pago payment identifier
// ======================================================

function isValidPaymentId(
  value: unknown
): value is string {
  return (
    typeof value === "string" &&
    /^[0-9]{1,30}$/.test(value)
  );
}

// ======================================================
// Process authoritative Mercado Pago settlement
// ======================================================

export async function settleSaaSMercadoPagoOrder(
  mpOrderId: string
): Promise<SaaSOrderSettlementResult> {
  const config = getSaaSMercadoPagoConfig();

  if (!isValidSaaSMPOrderId(mpOrderId, config.isTest)) {
    throw new SaaSMercadoPagoError(
      "SAAS_MP_INVALID_ORDER_ID",
      "El identificador de Mercado Pago no es válido."
    );
  }

  // ====================================================
  // Retrieve local order and invoice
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
    WHERE o.mp_order_id = ${mpOrderId}
    LIMIT 1
  `;

  if (!order) {
    await registerSaaSMPIncident({
      type: "unknown_order",
      mpOrderId,
      errorCode: "SAAS_MP_LOCAL_ORDER_NOT_FOUND",
      source: "settlement",
    });

    return {
      status: "not_found",
      mpOrderId,
    };
  }

  const localOrderId = String(order.id);
  const invoiceId = Number(order.invoice_id);
  const gymId = Number(order.gym_id);

  const externalReference = String(
    order.external_reference
  );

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
  // Financial incident registration
  // ====================================================

  async function requireReview(
    type: SaaSMPIncidentType,
    errorCode: string,
    mpPaymentId?: string,
    evidence?: Pick<SaaSMPIncidentInput, "mpSellerId" | "mpApplicationId">
  ): Promise<SaaSOrderSettlementResult> {
    await registerSaaSMPIncident({
      type,
      invoiceId,
      gymId,
      orderId: localOrderId,
      mpOrderId,
      mpPaymentId,
      externalReference,
      amount,
      errorCode,
      source: "settlement",
      ...evidence,
    });

    // Preserve processed orders.
    // Always lock invoice before updating the order.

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
        updated_at = NOW()
      FROM locked_invoice i
      WHERE o.id = ${localOrderId}::uuid
        AND o.invoice_id = i.id
        AND o.gym_id = i.gym_id
        AND o.mp_order_id = ${mpOrderId}
        AND o.is_test = ${config.isTest}::boolean
        AND o.mp_seller_id = ${config.sellerId}
        AND o.mp_application_id = ${config.applicationId}
        AND o.payment_id IS NULL
        AND o.status IN (
          'created',
          'requires_review'
        )
        AND (
          o.creation_lock_until IS NULL
          OR o.creation_lock_until <= NOW()
        )
    `;

    return {
      status: "requires_review",
      mpOrderId,
      localOrderId,
      errorCode,
    };
  }

  // ====================================================
  // Validate local financial context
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

  if (
    toSaaSAmountCents(order.invoice_amount) !==
    amountCents
  ) {
    return requireReview(
      "amount_mismatch",
      "SAAS_MP_LOCAL_INVOICE_AMOUNT_MISMATCH"
    );
  }

  // Creation may still own the order. Do not settle or mark it for review.
  if (order.status === "creating") {
    throw new SaaSMercadoPagoError(
      "SAAS_MP_ORDER_CREATION_PENDING",
      "La creación de la orden está pendiente de confirmación."
    );
  }

  // ====================================================
  // Verify Mercado Pago account
  // ====================================================

  await verifySaaSMercadoPagoAccount(config);

  // ====================================================
  // Retrieve authoritative remote order
  // ====================================================

  const remote = await getSaaSMercadoPagoOrder(
    config,
    mpOrderId
  );

  // ====================================================
  // Validate seller
  // ====================================================

  if (
    String(remote.user_id ?? "") !== config.sellerId
  ) {
    return requireReview(
      "seller_mismatch",
      "SAAS_MP_REMOTE_SELLER_MISMATCH",
      undefined,
      {
        mpSellerId: normalizeSaaSMPIncidentAccountId(remote.user_id),
        mpApplicationId: normalizeSaaSMPIncidentAccountId(
          isJsonObject(remote.integration_data)
            ? remote.integration_data.application_id : undefined
        ),
      }
    );
  }

  // ====================================================
  // Validate application
  // ====================================================

  if (
    !isJsonObject(remote.integration_data) ||
    String(
      remote.integration_data.application_id ?? ""
    ) !== config.applicationId
  ) {
    return requireReview(
      "application_mismatch",
      "SAAS_MP_REMOTE_APPLICATION_MISMATCH",
      undefined,
      {
        mpSellerId: normalizeSaaSMPIncidentAccountId(remote.user_id),
        mpApplicationId: normalizeSaaSMPIncidentAccountId(
          isJsonObject(remote.integration_data)
            ? remote.integration_data.application_id : undefined
        ),
      }
    );
  }

  // ====================================================
  // Validate external reference
  // ====================================================

  if (
    remote.external_reference !== externalReference
  ) {
    return requireReview(
      "reference_mismatch",
      "SAAS_MP_REMOTE_REFERENCE_MISMATCH"
    );
  }

  // ====================================================
  // Validate currency
  // ====================================================

  if (remote.currency !== "ARS") {
    return requireReview(
      "currency_mismatch",
      "SAAS_MP_REMOTE_CURRENCY_MISMATCH"
    );
  }

  // ====================================================
  // Validate total amount
  // ====================================================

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
  // Detect refunds and chargebacks
  // ====================================================

  if (
    remote.status === "refunded" ||
    remote.status_detail === "refunded" ||
    remote.status_detail === "partially_refunded"
  ) {
    return requireReview(
      "refund_detected",
      "SAAS_MP_REFUND_DETECTED"
    );
  }

  if (
    remote.status === "charged_back" ||
    remote.status_detail === "charged_back"
  ) {
    return requireReview(
      "chargeback_detected",
      "SAAS_MP_CHARGEBACK_DETECTED"
    );
  }

  // ====================================================
  // Only accredited orders can be settled
  // ====================================================

  if (
    remote.status !== "processed" ||
    remote.status_detail !== "accredited"
  ) {
    if (order.status === "processed") {
      return requireReview(
        "unexpected_payment",
        "SAAS_MP_PROCESSED_ORDER_STATUS_CHANGED"
      );
    }

    return {
      status: "pending",
      mpOrderId,
      localOrderId,
    };
  }

  // ====================================================
  // Validate amount effectively paid
  // ====================================================

  if (
    toSaaSAmountCents(remote.total_paid_amount) !==
    amountCents
  ) {
    return requireReview(
      "amount_mismatch",
      "SAAS_MP_TOTAL_PAID_AMOUNT_MISMATCH"
    );
  }

  // ====================================================
  // Validate payment history and select the accredited transaction
  // ====================================================

  if (
    !isJsonObject(remote.transactions) ||
    !Array.isArray(remote.transactions.payments) ||
    remote.transactions.payments.length === 0
  ) {
    return requireReview(
      "unexpected_payment",
      "SAAS_MP_INVALID_PAYMENT_TRANSACTIONS"
    );
  }

  let payment: Record<string, unknown> | undefined;

  for (const attempt of remote.transactions.payments) {
    if (!isJsonObject(attempt)) {
      return requireReview(
        "unexpected_payment",
        "SAAS_MP_INVALID_PAYMENT_OBJECT"
      );
    }

    if (attempt.status === "refunded" ||
        attempt.status_detail === "refunded" ||
        attempt.status_detail === "partially_refunded") {
      return requireReview("refund_detected", "SAAS_MP_REFUND_DETECTED");
    }

    if (attempt.status === "charged_back" ||
        attempt.status_detail === "charged_back") {
      return requireReview("chargeback_detected", "SAAS_MP_CHARGEBACK_DETECTED");
    }

    if (attempt.status === "processed" &&
        attempt.status_detail === "accredited") {
      if (payment !== undefined) {
        return requireReview(
          "unexpected_payment",
          "SAAS_MP_INVALID_PAYMENT_TRANSACTIONS"
        );
      }
      payment = attempt;
      continue;
    }

    // Match the checkout retry policy: only failed, unpaid attempts.
    if (attempt.status !== "failed" ||
        (attempt.paid_amount != null &&
         toSaaSAmountCents(attempt.paid_amount) !== 0)) {
      return requireReview(
        "unexpected_payment",
        "SAAS_MP_INVALID_PAYMENT_TRANSACTIONS"
      );
    }
  }

  if (!payment) {
    return requireReview(
      "unexpected_payment",
      "SAAS_MP_PAYMENT_NOT_ACCREDITED"
    );
  }

  // ====================================================
  // Validate payment identifier
  // ====================================================

  const mpPaymentId = payment.reference_id;

  if (!isValidPaymentId(mpPaymentId)) {
    return requireReview(
      "unexpected_payment",
      "SAAS_MP_INVALID_PAYMENT_REFERENCE"
    );
  }

  // ====================================================
  // Validate transaction amounts
  // ====================================================

  if (
    toSaaSAmountCents(payment.amount) !==
      amountCents ||
    toSaaSAmountCents(payment.paid_amount) !==
      amountCents
  ) {
    return requireReview(
      "amount_mismatch",
      "SAAS_MP_TRANSACTION_AMOUNT_MISMATCH",
      mpPaymentId
    );
  }

  // ====================================================
  // Execute atomic and idempotent settlement
  // ====================================================

  let paymentId: string;

  try {
    const [result] = await sql`
      SELECT public.settle_kivra_saas_mp_order(
        ${mpOrderId}::text,
        ${config.sellerId}::text,
        ${config.applicationId}::text,
        ${externalReference}::text,
        ${mpPaymentId}::text,
        ${amount}::numeric,
        'ARS'::text,
        'processed'::text,
        'accredited'::text
      )::text AS payment_id
    `;

    if (
      typeof result?.payment_id !== "string" ||
      !/^[1-9][0-9]*$/.test(result.payment_id)
    ) {
      throw new SaaSMercadoPagoError(
        "SAAS_MP_INVALID_SETTLEMENT_RESULT",
        "La acreditación no devolvió un pago válido."
      );
    }

    paymentId = result.payment_id;
  } catch (error) {
    const message = error instanceof Error ? error.message : "";

    // Only explicitly recognized business conflicts are financial incidents.
    // Unknown errors (including ambiguous commit outcomes) must be retried
    // through the idempotent settlement function.
    if (
      message === "SAAS_CASH_PAYMENT_EXISTS" ||
      message === "SAAS_TRANSFER_EXISTS"
    ) {
      return requireReview("payment_method_conflict", message, mpPaymentId);
    }

    if (
      message === "SAAS_MP_PAYMENT_EXISTS" ||
      message === "SAAS_MP_IDEMPOTENCY_CONFLICT"
    ) {
      return requireReview("duplicate_payment", message, mpPaymentId);
    }

    if (message === "SAAS_INVOICE_NOT_PAYABLE") {
      return requireReview("invoice_not_payable", message, mpPaymentId);
    }

    throw new SaaSMercadoPagoError(
      "SAAS_MP_SETTLEMENT_RETRY_REQUIRED",
      "No se pudo confirmar la acreditación. Se requiere reintentar."
    );
  }

  // ====================================================
  // Successful settlement
  // ====================================================

  console.info("[SAAS MP ORDER SETTLED]", {
    localOrderId,
    mpOrderId,
    invoiceId,
    gymId,
    paymentId,
  });

  return {
    status: "processed",
    localOrderId,
    mpOrderId,
    paymentId,
  };
}
