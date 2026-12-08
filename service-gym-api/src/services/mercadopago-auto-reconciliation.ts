import { randomUUID } from "crypto";
import { sql } from "../db/neon";
import {
  processMercadoPagoOrder,
  MercadoPagoOrderError,
} from "./mercadopago-orders";

const JOB_NAME = "mercadopago-orders";
const LOCK_SECONDS = 600;

function readInteger(name: string, fallback: number, min: number, max: number): number {
  const raw = process.env[name];
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error(`Invalid configuration: ${name}`);
  }
  return value;
}

function getRetrySeconds(attempts: number, baseSeconds: number): number {
  if (attempts <= 3) return baseSeconds;
  if (attempts <= 6) return baseSeconds * 3;
  if (attempts <= 12) return baseSeconds * 6;
  return baseSeconds * 12;
}

async function acquireLock(lockId: string): Promise<boolean> {
  const rows = await sql`
    UPDATE public.mercadopago_reconciliation_jobs
    SET lock_id = ${lockId}::uuid,
        lock_until = NOW() + (${LOCK_SECONDS}::integer * INTERVAL '1 second'),
        last_started_at = NOW(), updated_at = NOW()
    WHERE job_name = ${JOB_NAME}
      AND (lock_id IS NULL OR lock_until <= NOW())
    RETURNING job_name
  `;
  return rows.length === 1;
}

async function renewLock(lockId: string): Promise<boolean> {
  const rows = await sql`
    UPDATE public.mercadopago_reconciliation_jobs
    SET lock_until = NOW() + (${LOCK_SECONDS}::integer * INTERVAL '1 second'),
        updated_at = NOW()
    WHERE job_name = ${JOB_NAME}
      AND lock_id = ${lockId}::uuid AND lock_until > NOW()
    RETURNING job_name
  `;
  return rows.length === 1;
}

async function releaseLock(lockId: string): Promise<void> {
  await sql`
    UPDATE public.mercadopago_reconciliation_jobs
    SET lock_id = NULL, lock_until = NULL,
        last_finished_at = NOW(), updated_at = NOW()
    WHERE job_name = ${JOB_NAME} AND lock_id = ${lockId}::uuid
  `;
}

export async function runMercadoPagoAutoReconciliation() {
  const summary = {
    status: "completed", selected: 0, attempted: 0,
    processed: 0, pending: 0, skipped: 0, errors: 0,
  };
  const testMode = process.env.MP_OAUTH_TEST_MODE;
  if (process.env.MP_AUTO_RECONCILIATION_ENABLED !== "true" ||
      (testMode !== "true" && testMode !== "false")) {
    return { ...summary, status: "disabled" };
  }
  const isTestMode = testMode === "true";
  const batchSize = readInteger("MP_AUTO_RECONCILIATION_BATCH_SIZE", 20, 1, 100);
  const intervalSeconds = readInteger("MP_AUTO_RECONCILIATION_INTERVAL_SECONDS", 300, 300, 3600);
  const applicationId = process.env.MP_CLIENT_ID?.trim();
  const sellerId = isTestMode ? process.env.MP_OAUTH_ALLOWED_TEST_SELLER_ID?.trim() : null;
  if (!applicationId || !/^\d+$/.test(applicationId) ||
      (isTestMode && (!sellerId || !/^\d+$/.test(sellerId)))) {
    throw new Error("Invalid Mercado Pago reconciliation configuration.");
  }
  const lockId = randomUUID();
  if (!(await acquireLock(lockId))) return { ...summary, status: "locked" };

  try {
    // Keep eligibility aligned with processMercadoPagoOrder.
    const orders = await sql`
      SELECT id, gym_id, mp_order_id
      FROM public.mercadopago_orders AS o
      WHERE (
        o.status = 'created' OR (
          o.status = 'requires_review'
          AND o.last_error_code IN ('MP_ORDER_QUERY_FAILED', 'UNCERTAIN_CREATION')
          AND o.creation_attempts = 1
          AND o.creation_lock_id IS NULL AND o.creation_lock_until IS NULL
        )
      )
      AND o.payment_id IS NULL
      AND o.mp_order_id ~ '^ORD[A-Z0-9]{1,97}$'
      AND o.mp_application_id = ${applicationId}
      AND (${isTestMode} = false OR o.mp_seller_id = ${sellerId ?? null})
      AND o.next_reconciliation_at <= NOW()
      ORDER BY o.next_reconciliation_at ASC, o.created_at ASC, o.id ASC
      LIMIT ${batchSize}
    `;
    summary.selected = orders.length;
    for (const order of orders) {
      if (!(await renewLock(lockId))) {
        summary.status = "lock_lost";
        break;
      }
      const orderId = String(order.id);
      const gymId = Number(order.gym_id);
      const mpOrderId = String(order.mp_order_id);
      if (!Number.isSafeInteger(gymId) || gymId <= 0 || !/^ORD[A-Z0-9]{1,97}$/.test(mpOrderId)) {
        summary.skipped++;
        continue;
      }
      const [claimed] = await sql`
        UPDATE public.mercadopago_orders AS o
        SET reconciliation_attempts = reconciliation_attempts + 1,
            last_reconciliation_at = NOW(),
            next_reconciliation_at = NOW() + (${intervalSeconds}::integer * INTERVAL '1 second')
        WHERE o.id = ${orderId}::uuid
          AND o.gym_id = ${gymId} AND o.mp_order_id = ${mpOrderId}
          AND o.mp_application_id = ${applicationId}
          AND (${isTestMode} = false OR o.mp_seller_id = ${sellerId ?? null})
          AND (
            o.status = 'created' OR (
              o.status = 'requires_review'
              AND o.last_error_code IN ('MP_ORDER_QUERY_FAILED', 'UNCERTAIN_CREATION')
              AND o.creation_attempts = 1
              AND o.creation_lock_id IS NULL AND o.creation_lock_until IS NULL
            )
          )
          AND o.payment_id IS NULL AND o.next_reconciliation_at <= NOW()
          AND EXISTS (
            SELECT 1 FROM public.mercadopago_reconciliation_jobs j
            WHERE j.job_name = ${JOB_NAME} AND j.lock_id = ${lockId}::uuid
              AND j.lock_until > NOW()
          )
        RETURNING reconciliation_attempts
      `;
      if (!claimed) { summary.skipped++; continue; }
      summary.attempted++;
      const attempts = Number(claimed.reconciliation_attempts);
      const retrySeconds = getRetrySeconds(attempts, intervalSeconds);
      let errorCode: string | null = null;
      try {
        const result = await processMercadoPagoOrder(mpOrderId, gymId);
        if (result.status === "processed") summary.processed++;
        else if (result.status === "not_accredited") summary.pending++;
        else summary.skipped++;
        console.info("[MP AUTO RECONCILIATION]", {
          gymId, mpOrderId, status: result.status, paymentId: result.paymentId, attempts,
        });
      } catch (error) {
        summary.errors++;
        const code = error instanceof MercadoPagoOrderError ? error.code : "UNEXPECTED_ERROR";
        errorCode = typeof code === "string" && /^[A-Z0-9_]{1,100}$/.test(code)
          ? code : "UNEXPECTED_ERROR";
        console.warn("[MP AUTO RECONCILIATION FAILED]", { gymId, mpOrderId, attempts, code: errorCode });
      }
      if (!(await renewLock(lockId))) {
        summary.status = "lock_lost";
        break;
      }
      await sql`
        UPDATE public.mercadopago_orders AS o
        SET reconciliation_last_error_code = ${errorCode},
            next_reconciliation_at = CASE
              WHEN o.payment_id IS NULL AND (
                o.status = 'created' OR (
                  o.status = 'requires_review'
                  AND o.last_error_code IN ('MP_ORDER_QUERY_FAILED', 'UNCERTAIN_CREATION')
                  AND o.creation_attempts = 1
                  AND o.creation_lock_id IS NULL AND o.creation_lock_until IS NULL
                )
              ) THEN NOW() + (${retrySeconds}::integer * INTERVAL '1 second')
              ELSE o.next_reconciliation_at
            END
        WHERE o.id = ${orderId}::uuid AND o.gym_id = ${gymId}
          AND o.mp_order_id = ${mpOrderId}
          AND o.mp_application_id = ${applicationId}
          AND (${isTestMode} = false OR o.mp_seller_id = ${sellerId ?? null})
          AND o.reconciliation_attempts = ${attempts}
          AND EXISTS (
            SELECT 1 FROM public.mercadopago_reconciliation_jobs j
            WHERE j.job_name = ${JOB_NAME} AND j.lock_id = ${lockId}::uuid
              AND j.lock_until > NOW()
          )
      `;
    }
    return summary;
  } finally {
    await releaseLock(lockId);
  }
}
