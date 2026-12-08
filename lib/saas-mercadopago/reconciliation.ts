import "server-only";

import { sql } from "@/lib/db";

import {
  getSaaSMercadoPagoConfig,
  type SaaSMercadoPagoConfig,
  SaaSMercadoPagoError,
} from "./config";

import {
  isValidSaaSMPOrderId,
  toSaaSAmountCents,
} from "./client";

import {
  registerSaaSMPIncident,
} from "./incidents";

import {
  recoverSaaSMercadoPagoOrder,
} from "./recovery";

import {
  settleSaaSMercadoPagoOrder,
} from "./settlement";

// ======================================================
// Reconciliation configuration
// ======================================================

const MAX_BATCH_SIZE = 20;

const RETRY_INTERVALS_MINUTES = [
  15,
  30,
  60,
  120,
  240,
  480,
  720,
  1440,
];

// ======================================================
// Reconciliation result
// ======================================================

export interface SaaSMPReconciliationResult {
  enabled: boolean;
  selected: number;
  processed: number;
  recovered: number;
  pending: number;
  requiresReview: number;
  failed: number;
  skipped: number;
}

interface ReconciliationCandidate {
  id: string;
  invoice_id: number;
  gym_id: number;
  mp_order_id: string | null;
  status: string;
  reconciliation_attempts: number;
  external_reference: string;
  amount: string;
}

// ======================================================
// Independent reconciliation activation
// ======================================================

export function isSaaSMPReconciliationEnabled(): boolean {
  return (
    process.env
      .KIVRA_SAAS_ORDERS_RECONCILIATION_ENABLED ===
    "true"
  );
}

// ======================================================
// Calculate progressive retry interval
// ======================================================

function getRetryMinutes(
  attempts: number
): number {
  const index = Math.min(
    Math.max(attempts - 1, 0),
    RETRY_INTERVALS_MINUTES.length - 1
  );

  return RETRY_INTERVALS_MINUTES[index];
}

// ======================================================
// Safe error classification
// ======================================================

function getSafeErrorCode(
  error: unknown
): string {
  if (
    error instanceof SaaSMercadoPagoError &&
    /^[A-Z0-9_]{1,100}$/.test(error.code)
  ) {
    return error.code;
  }

  return "SAAS_MP_RECONCILIATION_FAILED";
}

// ======================================================
// Claim reconciliation candidate
// Lock invoice before updating the order
// ======================================================

async function claimCandidate(
  config: SaaSMercadoPagoConfig,
  candidate: ReconciliationCandidate
): Promise<number | null> {
  const [claimed] = await sql`
    WITH locked_invoice AS MATERIALIZED (
      SELECT id, gym_id
      FROM public.saas_invoices
      WHERE id = ${candidate.invoice_id}::integer
        AND gym_id = ${candidate.gym_id}::integer
      FOR UPDATE
    )
    UPDATE public.saas_mp_orders o
    SET
      reconciliation_attempts =
        o.reconciliation_attempts + 1,
      last_reconciliation_at = NOW(),
      next_reconciliation_at =
        NOW() + INTERVAL '15 minutes',
      reconciliation_last_error_code = NULL,
      updated_at = NOW()
    FROM locked_invoice i
    WHERE o.id = ${candidate.id}::uuid
      AND o.invoice_id = i.id
      AND o.gym_id = i.gym_id
      AND o.is_test = ${config.isTest}::boolean
      AND o.mp_seller_id = ${config.sellerId}
      AND o.mp_application_id = ${config.applicationId}
      AND o.payment_id IS NULL
      AND o.reconciliation_attempts =
        ${candidate.reconciliation_attempts}::integer
      AND o.reconciliation_attempts < 2147483647
      AND o.next_reconciliation_at <= NOW()
      AND (
        o.creation_lock_until IS NULL
        OR o.creation_lock_until <= NOW()
      )
      AND (
        o.status IN ('created', 'requires_review')
        OR (
          o.status = 'creating'
          AND o.creation_attempts > 0
        )
      )
    RETURNING o.reconciliation_attempts
  `;

  if (!claimed) {
    return null;
  }

  const attempts = Number(
    claimed.reconciliation_attempts
  );

  if (
    !Number.isSafeInteger(attempts) ||
    attempts <= 0
  ) {
    throw new SaaSMercadoPagoError(
      "SAAS_MP_INVALID_RECONCILIATION_ATTEMPTS",
      "El contador de conciliación no es válido."
    );
  }

  return attempts;
}

// ======================================================
// Schedule next reconciliation
// Never modify a processed order
// ======================================================

async function scheduleNextReconciliation(
  config: SaaSMercadoPagoConfig,
  candidate: ReconciliationCandidate,
  attempts: number,
  errorCode: string | null,
  minimumMinutes = 0
): Promise<void> {
  const retryMinutes = Math.max(
    getRetryMinutes(attempts),
    minimumMinutes
  );

  await sql`
    WITH locked_invoice AS MATERIALIZED (
      SELECT id, gym_id
      FROM public.saas_invoices
      WHERE id = ${candidate.invoice_id}::integer
        AND gym_id = ${candidate.gym_id}::integer
      FOR UPDATE
    )
    UPDATE public.saas_mp_orders o
    SET
      next_reconciliation_at =
        NOW() + (
          ${retryMinutes}::integer *
          INTERVAL '1 minute'
        ),
      reconciliation_last_error_code =
        ${errorCode},
      updated_at = NOW()
    FROM locked_invoice i
    WHERE o.id = ${candidate.id}::uuid
      AND o.invoice_id = i.id
      AND o.gym_id = i.gym_id
      AND o.is_test = ${config.isTest}::boolean
      AND o.mp_seller_id = ${config.sellerId}
      AND o.mp_application_id = ${config.applicationId}
      AND o.payment_id IS NULL
      AND o.reconciliation_attempts =
        ${attempts}::integer
      AND o.status IN (
        'creating',
        'created',
        'requires_review'
      )
  `;
}

// ======================================================
// Recover abandoned creation
// Never repeat the remote POST
// ======================================================

async function recoverAbandonedCreation(
  config: SaaSMercadoPagoConfig,
  candidate: ReconciliationCandidate,
  attempts: number
): Promise<boolean> {
  const [updated] = await sql`
    WITH locked_invoice AS MATERIALIZED (
      SELECT id, gym_id
      FROM public.saas_invoices
      WHERE id = ${candidate.invoice_id}::integer
        AND gym_id = ${candidate.gym_id}::integer
      FOR UPDATE
    )
    UPDATE public.saas_mp_orders o
    SET
      status = 'requires_review',
      last_error_code =
        'SAAS_MP_UNCERTAIN_CREATION',
      creation_lock_id = NULL,
      creation_lock_until = NULL,
      updated_at = NOW()
    FROM locked_invoice i
    WHERE o.id = ${candidate.id}::uuid
      AND o.invoice_id = i.id
      AND o.gym_id = i.gym_id
      AND o.is_test = ${config.isTest}::boolean
      AND o.mp_seller_id = ${config.sellerId}
      AND o.mp_application_id = ${config.applicationId}
      AND o.status = 'creating'
      AND o.creation_attempts > 0
      AND o.payment_id IS NULL
      AND o.reconciliation_attempts =
        ${attempts}::integer
      AND (
        o.creation_lock_until IS NULL
        OR o.creation_lock_until <= NOW()
      )
    RETURNING o.id
  `;

  return Boolean(updated);
}

// ======================================================
// Register uncertain remote identity
// ======================================================

async function registerUncertainCreation(
  candidate: ReconciliationCandidate
): Promise<void> {
  const amountCents = toSaaSAmountCents(
    candidate.amount
  );

  if (
    amountCents === null ||
    amountCents <= 0
  ) {
    throw new SaaSMercadoPagoError(
      "SAAS_MP_INVALID_LOCAL_AMOUNT",
      "El importe local no es válido."
    );
  }

  await registerSaaSMPIncident({
    type: "uncertain_creation",
    invoiceId: candidate.invoice_id,
    gymId: candidate.gym_id,
    orderId: candidate.id,
    externalReference:
      candidate.external_reference,
    amount: (amountCents / 100).toFixed(2),
    errorCode:
      "SAAS_MP_REMOTE_ORDER_ID_MISSING",
    source: "reconciliation",
  });
}

// ======================================================
// Main reconciliation service
// ======================================================

export async function reconcileSaaSMercadoPagoOrders(
  batchSize = MAX_BATCH_SIZE
): Promise<SaaSMPReconciliationResult> {
  const result: SaaSMPReconciliationResult = {
    enabled: isSaaSMPReconciliationEnabled(),
    selected: 0,
    processed: 0,
    recovered: 0,
    pending: 0,
    requiresReview: 0,
    failed: 0,
    skipped: 0,
  };

  if (!result.enabled) {
    return result;
  }

  const config = getSaaSMercadoPagoConfig();

  if (
    !Number.isSafeInteger(batchSize) ||
    batchSize < 1 ||
    batchSize > MAX_BATCH_SIZE
  ) {
    throw new SaaSMercadoPagoError(
      "SAAS_MP_INVALID_BATCH_SIZE",
      "El tamaño del lote no es válido."
    );
  }

  // ====================================================
  // Select eligible orders
  // ====================================================

  const rows = await sql`
    SELECT
      id,
      invoice_id,
      gym_id,
      mp_order_id,
      status,
      reconciliation_attempts,
      external_reference,
      amount::text AS amount
    FROM public.saas_mp_orders
    WHERE is_test = ${config.isTest}::boolean
      AND mp_seller_id = ${config.sellerId}
      AND mp_application_id =
        ${config.applicationId}
      AND payment_id IS NULL
      AND next_reconciliation_at <= NOW()
      AND created_at <=
        NOW() - INTERVAL '15 minutes'
      AND (
        creation_lock_until IS NULL
        OR creation_lock_until <= NOW()
      )
      AND (
        status IN ('created', 'requires_review')
        OR (
          status = 'creating'
          AND creation_attempts > 0
          AND last_attempt_at <=
            NOW() - INTERVAL '15 minutes'
        )
      )
    ORDER BY
      next_reconciliation_at ASC,
      created_at ASC,
      id ASC
    LIMIT ${batchSize}::integer
  `;

  const candidates: ReconciliationCandidate[] =
    rows.map((row) => ({
      id: String(row.id),
      invoice_id: Number(row.invoice_id),
      gym_id: Number(row.gym_id),
      mp_order_id:
        row.mp_order_id === null
          ? null
          : String(row.mp_order_id),
      status: String(row.status),
      reconciliation_attempts: Number(
        row.reconciliation_attempts
      ),
      external_reference: String(
        row.external_reference
      ),
      amount: String(row.amount),
    }));

  result.selected = candidates.length;

  // ====================================================
  // Process sequentially
  // ====================================================

  for (const candidate of candidates) {
    let attempts: number | null = null;

    try {
      attempts = await claimCandidate(
        config,
        candidate
      );

      if (attempts === null) {
        result.skipped++;
        continue;
      }

      // ================================================
      // Handle abandoned creation
      // ================================================

      if (candidate.status === "creating") {
        const recovered =
          await recoverAbandonedCreation(
            config,
            candidate,
            attempts
          );

        if (!recovered) {
          result.skipped++;
          continue;
        }
      }

      // ================================================
      // Refresh local state after claiming
      // ================================================

      const [current] = await sql`
        SELECT
          status,
          mp_order_id,
          payment_id
        FROM public.saas_mp_orders
        WHERE id = ${candidate.id}::uuid
          AND is_test = ${config.isTest}::boolean
          AND mp_seller_id = ${config.sellerId}
          AND mp_application_id = ${config.applicationId}
      `;

      if (
        !current ||
        current.status === "processed" ||
        current.payment_id !== null
      ) {
        result.skipped++;
        continue;
      }

      if (
        current.status !== "created" &&
        current.status !== "requires_review"
      ) {
        result.skipped++;
        continue;
      }

      const mpOrderId = current.mp_order_id;

      // ================================================
      // Missing remote order identity
      // ================================================

      if (!isValidSaaSMPOrderId(mpOrderId, config.isTest)) {
        await registerUncertainCreation(
          candidate
        );

        await scheduleNextReconciliation(
          config,
          candidate,
          attempts,
          "SAAS_MP_REMOTE_ORDER_ID_MISSING",
          1440
        );

        result.requiresReview++;
        continue;
      }

      // ================================================
      // Recover or verify existing order
      // ================================================

      const recovery =
        await recoverSaaSMercadoPagoOrder(
          candidate.id
        );

      if (
        recovery.status ===
        "already_processed"
      ) {
        result.skipped++;
        continue;
      }

      if (
        recovery.status ===
        "ready_for_settlement"
      ) {
        const settlement =
          await settleSaaSMercadoPagoOrder(
            mpOrderId
          );

        if (
          settlement.status === "processed"
        ) {
          result.processed++;
          continue;
        }

        if (
          settlement.status ===
          "requires_review"
        ) {
          await scheduleNextReconciliation(
            config,
            candidate,
            attempts,
            settlement.errorCode ??
              "SAAS_MP_SETTLEMENT_REVIEW"
          );

          result.requiresReview++;
          continue;
        }

        if (
          settlement.status === "not_found"
        ) {
          await scheduleNextReconciliation(
            config,
            candidate,
            attempts,
            "SAAS_MP_LOCAL_ORDER_NOT_FOUND"
          );

          result.failed++;
          continue;
        }

        await scheduleNextReconciliation(
          config,
          candidate,
          attempts,
          null
        );

        result.pending++;
        continue;
      }

      // ================================================
      // Recovered checkout
      // ================================================

      if (recovery.status === "recovered") {
        await scheduleNextReconciliation(
          config,
          candidate,
          attempts,
          null
        );

        result.recovered++;
        continue;
      }

      // ================================================
      // Financial review
      // ================================================

      if (
        recovery.status === "requires_review"
      ) {
        await scheduleNextReconciliation(
          config,
          candidate,
          attempts,
          recovery.errorCode ??
            "SAAS_MP_RECOVERY_REVIEW"
        );

        result.requiresReview++;
        continue;
      }

      if (recovery.status === "not_found") {
        await scheduleNextReconciliation(
          config,
          candidate,
          attempts,
          "SAAS_MP_LOCAL_ORDER_NOT_FOUND"
        );

        result.failed++;
        continue;
      }

      // ================================================
      // Still pending
      // ================================================

      await scheduleNextReconciliation(
        config,
        candidate,
        attempts,
        null
      );

      result.pending++;

    } catch (error) {
      result.failed++;

      const errorCode =
        getSafeErrorCode(error);

      console.error(
        "[SAAS MP RECONCILIATION FAILED]",
        {
          localOrderId: candidate.id,
          errorCode,
        }
      );

      if (attempts !== null) {
        try {
          await scheduleNextReconciliation(
            config,
            candidate,
            attempts,
            errorCode
          );
        } catch {
          console.error(
            "[SAAS MP RECONCILIATION SCHEDULE FAILED]",
            {
              localOrderId: candidate.id,
            }
          );
        }
      }
    }
  }

  console.info(
    "[SAAS MP RECONCILIATION COMPLETED]",
    result
  );

  return result;
}