import "server-only";

import { randomUUID } from "node:crypto";
import { sql } from "@/lib/db";

import {
  getSaaSMercadoPagoConfig,
  isSaaSOrdersEnabled,
  SaaSMercadoPagoError,
} from "./config";

import {
  verifySaaSMercadoPagoAccount,
  createSaaSMercadoPagoRemoteOrder,
  getSaaSMercadoPagoOrder,
  validateSaaSRemoteOrderContext,
  isValidSaaSMPOrderId,
  isValidSaaSCheckoutUrl,
  isSaaSOrderAvailableForCheckout,
  toSaaSAmountCents,
} from "./client";

interface CreateSaaSOrderInput {
  invoiceId: number;
  gymId: number;
  userId: number;
}

interface SaaSCheckoutResult {
  orderId: string;
  checkoutUrl: string;
  checkoutMode: "orders";
  reused: boolean;
}

// ======================================================
// Restrict order creation to Neon DEV
// ======================================================

function assertDevelopmentDatabase(): void {
  let databaseUrl: URL;

  try {
    databaseUrl = new URL(
      process.env.DATABASE_URL ?? ""
    );
  } catch {
    throw new SaaSMercadoPagoError(
      "SAAS_INVALID_DATABASE",
      "La conexión a la base de datos no es válida."
    );
  }

  if (
    databaseUrl.hostname !==
    "ep-cold-night-ahc1wyc1-pooler.c-3.us-east-1.aws.neon.tech"
  ) {
    throw new SaaSMercadoPagoError(
      "SAAS_DATABASE_NOT_DEV",
      "La creación de órdenes está restringida a DEV."
    );
  }
}

// ======================================================
// Create or reuse a SaaS order
// ======================================================

export async function createSaaSMercadoPagoOrder(
  input: CreateSaaSOrderInput
): Promise<SaaSCheckoutResult> {
  const { invoiceId, gymId, userId } = input;

  if (!isSaaSOrdersEnabled()) {
    throw new SaaSMercadoPagoError(
      "SAAS_ORDERS_DISABLED",
      "Los pagos mediante Orders no están habilitados."
    );
  }

  assertDevelopmentDatabase();

  if (
    ![invoiceId, gymId, userId].every(
      (id) => Number.isSafeInteger(id) && id > 0
    )
  ) {
    throw new SaaSMercadoPagoError(
      "SAAS_INVALID_CHECKOUT",
      "Los datos del checkout no son válidos."
    );
  }

  const config = getSaaSMercadoPagoConfig();

  // Verify the configured seller before reserving an order.

  await verifySaaSMercadoPagoAccount(config);

  // ====================================================
  // Reserve the order transactionally
  // ====================================================

  const [order] = await sql`
    SELECT *
    FROM public.reserve_kivra_saas_mp_order(
      ${invoiceId}::integer,
      ${gymId}::integer,
      ${userId}::integer,
      ${config.sellerId}::text,
      ${config.applicationId}::text,
      ${config.isTest}::boolean
    )
  `;

  if (
    !order ||
    Number(order.invoice_id) !== invoiceId ||
    Number(order.gym_id) !== gymId ||
    String(order.mp_seller_id) !== config.sellerId ||
    String(order.mp_application_id) !==
      config.applicationId ||
    order.is_test !== true ||
    order.currency !== "ARS"
  ) {
    throw new SaaSMercadoPagoError(
      "SAAS_ORDER_CONTEXT_MISMATCH",
      "El contexto de la orden no es válido."
    );
  }

  const localOrderId = String(order.id);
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
      "SAAS_INVALID_ORDER_AMOUNT",
      "El importe de la orden no es válido."
    );
  }

  const amount =
    `${Math.floor(amountCents / 100)}.` +
    String(amountCents % 100).padStart(2, "0");

  // ====================================================
  // Reuse an existing verified order
  // ====================================================

  if (order.status === "created") {
    const mpOrderId = order.mp_order_id;
    const checkoutUrl = order.checkout_url;

    if (
      !isValidSaaSMPOrderId(mpOrderId) ||
      typeof checkoutUrl !== "string" ||
      !isValidSaaSCheckoutUrl(
        checkoutUrl,
        mpOrderId
      )
    ) {
      throw new SaaSMercadoPagoError(
        "SAAS_INVALID_EXISTING_ORDER",
        "La orden existente requiere revisión."
      );
    }

    const remote = await getSaaSMercadoPagoOrder(
      config,
      mpOrderId
    );

    validateSaaSRemoteOrderContext(
      config,
      remote,
      {
        mpOrderId,
        externalReference,
        amount,
      }
    );

    if (
      remote.checkout_url !== checkoutUrl ||
      !isSaaSOrderAvailableForCheckout(remote)
    ) {
      throw new SaaSMercadoPagoError(
        "SAAS_ORDER_NOT_AVAILABLE",
        "La orden no está disponible para iniciar un pago."
      );
    }

    const [reusable] = await sql`
      WITH locked_invoice AS MATERIALIZED (
        SELECT id, gym_id, status, amount
        FROM public.saas_invoices
        WHERE id = ${invoiceId}::integer
          AND gym_id = ${gymId}::integer
        FOR UPDATE
      )
      UPDATE public.saas_mp_orders o
      SET
        mp_status = ${String(remote.status)},
        mp_status_detail = ${
          remote.status_detail === "waiting_retry"
            ? "waiting_retry"
            : null
        },
        updated_at = NOW()
      FROM locked_invoice i
      WHERE o.invoice_id = i.id
        AND o.gym_id = i.gym_id
        AND o.id = ${localOrderId}::uuid
        AND o.mp_order_id = ${mpOrderId}
        AND i.status IN ('pending', 'overdue')
        AND i.amount = o.amount
        AND o.status = 'created'
        AND (o.creation_lock_until IS NULL OR o.creation_lock_until <= NOW())
        AND o.payment_id IS NULL
        AND (
          o.mp_status IS DISTINCT FROM 'action_required'
          OR ${String(remote.status)} = 'action_required'
        )
      RETURNING o.id
    `;

    if (!reusable) {
      throw new SaaSMercadoPagoError(
        "SAAS_ORDER_NOT_AVAILABLE",
        "La orden requiere una nueva verificación."
      );
    }

    return {
      orderId: mpOrderId,
      checkoutUrl,
      checkoutMode: "orders",
      reused: true,
    };
  }

  // ====================================================
  // Only new orders can initiate a remote POST
  // ====================================================

  if (order.status !== "creating") {
    throw new SaaSMercadoPagoError(
      "SAAS_ORDER_REQUIRES_REVIEW",
      "La orden requiere confirmación o revisión."
    );
  }

  const returnUrl = new URL(
    "/admin/mi-suscripcion",
    config.frontendOrigin
  );

  returnUrl.searchParams.set(
    "mp_order",
    localOrderId
  );

  const payload = {
    type: "online",
    processing_mode: "manual",
    total_amount: amount,
    external_reference: externalReference,
    config: {
      online: {
        success_url: returnUrl.toString(),
        failure_url: returnUrl.toString(),
        pending_url: returnUrl.toString(),
        auto_return: "all",
      },
    },
    items: [
      {
        title: `Kivra SaaS - Factura #${invoiceId}`,
        unit_price: amount,
        quantity: 1,
      },
    ],
  };

  // ====================================================
  // Persist payload and acquire exclusive creation lock
  // ====================================================

  const lockId = randomUUID();

  const [locked] = await sql`
    WITH locked_invoice AS MATERIALIZED (
      SELECT id, gym_id, status, amount
      FROM public.saas_invoices
      WHERE id = ${invoiceId}::integer
        AND gym_id = ${gymId}::integer
      FOR UPDATE
    )
    UPDATE public.saas_mp_orders o
    SET
      request_payload = COALESCE(
        request_payload,
        ${JSON.stringify(payload)}::jsonb
      ),
      creation_lock_id = ${lockId}::uuid,
      creation_lock_until =
        NOW() + INTERVAL '120 seconds',
      creation_attempts = creation_attempts + 1,
      last_attempt_at = NOW(),
      updated_at = NOW()
    FROM locked_invoice i
    WHERE o.invoice_id = i.id
      AND o.gym_id = i.gym_id
      AND o.id = ${localOrderId}::uuid
      AND i.status IN ('pending', 'overdue')
      AND i.amount = o.amount
      AND o.status = 'creating'
      AND creation_attempts = 0
      AND creation_lock_id IS NULL
      AND mp_order_id IS NULL
      AND payment_id IS NULL
      AND (
        request_payload IS NULL
        OR request_payload =
          ${JSON.stringify(payload)}::jsonb
      )
    RETURNING o.*
  `;

  if (!locked) {
    await sql`
      WITH locked_invoice AS MATERIALIZED (
        SELECT id, gym_id, status, amount
        FROM public.saas_invoices
        WHERE id = ${invoiceId}::integer
          AND gym_id = ${gymId}::integer
        FOR UPDATE
      )
      UPDATE public.saas_mp_orders o
      SET
        status = 'requires_review',
        last_error_code = 'UNCERTAIN_CREATION',
        creation_lock_id = NULL,
        creation_lock_until = NULL,
        updated_at = NOW()
      FROM locked_invoice i
      WHERE o.invoice_id = i.id
        AND o.gym_id = i.gym_id
        AND o.id = ${localOrderId}::uuid
        AND o.status = 'creating'
        AND creation_attempts > 0
        AND (
          creation_lock_until IS NULL
          OR creation_lock_until <= NOW()
        )
    `;

    throw new SaaSMercadoPagoError(
      "SAAS_ORDER_CREATION_PENDING",
      "La creación de la orden está pendiente de confirmación."
    );
  }

  // ====================================================
  // Create and verify the remote order
  // ====================================================

  try {
    const persistedPayload: unknown =
      locked.request_payload;

    if (
      !persistedPayload ||
      typeof persistedPayload !== "object" ||
      Array.isArray(persistedPayload)
    ) {
      throw new SaaSMercadoPagoError(
        "SAAS_INVALID_PERSISTED_PAYLOAD",
        "La solicitud persistida no es válida."
      );
    }

    const mpOrderId =
      await createSaaSMercadoPagoRemoteOrder(
        config,
        persistedPayload as Record<string, unknown>,
        String(locked.idempotency_key)
      );

    // Persist the remote identity before any further HTTP request.
    const [identified] = await sql`
      WITH locked_invoice AS MATERIALIZED (
        SELECT id, gym_id, status, amount
        FROM public.saas_invoices
        WHERE id = ${invoiceId}::integer
          AND gym_id = ${gymId}::integer
        FOR UPDATE
      )
      UPDATE public.saas_mp_orders o
      SET mp_order_id = ${mpOrderId},
          updated_at = NOW()
      FROM locked_invoice i
      WHERE o.invoice_id = i.id
        AND o.gym_id = i.gym_id
        AND o.id = ${localOrderId}::uuid
        AND o.status = 'creating'
        AND creation_lock_id = ${lockId}::uuid
        AND creation_attempts = 1
        AND payment_id IS NULL
        AND (mp_order_id IS NULL OR mp_order_id = ${mpOrderId})
      RETURNING o.id
    `;

    if (!identified) {
      throw new SaaSMercadoPagoError(
        "SAAS_ORDER_ID_PERSISTENCE_FAILED",
        "No se pudo registrar el identificador remoto de la orden."
      );
    }

    const remote = await getSaaSMercadoPagoOrder(
      config,
      mpOrderId
    );

    validateSaaSRemoteOrderContext(
      config,
      remote,
      {
        mpOrderId,
        externalReference,
        amount,
      }
    );

    const checkoutUrl = remote.checkout_url;

    if (
      typeof checkoutUrl !== "string" ||
      !isValidSaaSCheckoutUrl(
        checkoutUrl,
        mpOrderId
      )
    ) {
      throw new SaaSMercadoPagoError(
        "SAAS_INVALID_CHECKOUT_URL",
        "La URL de pago no es válida."
      );
    }

    if (
      typeof remote.status !== "string" ||
      remote.status.length === 0 ||
      remote.status.length > 50
    ) {
      throw new SaaSMercadoPagoError(
        "SAAS_INVALID_REMOTE_STATUS",
        "El estado remoto no es válido."
      );
    }

    const statusDetail =
      typeof remote.status_detail === "string" &&
      remote.status_detail.length <= 100
        ? remote.status_detail
        : null;

    if (!isSaaSOrderAvailableForCheckout(remote)) {
      throw new SaaSMercadoPagoError(
        "SAAS_ORDER_NOT_AVAILABLE",
        "La orden requiere una verificación de su estado."
      );
    }

    // Save only if this process still owns the lock.

    const [saved] = await sql`
      WITH locked_invoice AS MATERIALIZED (
        SELECT id, gym_id, status, amount
        FROM public.saas_invoices
        WHERE id = ${invoiceId}::integer
          AND gym_id = ${gymId}::integer
        FOR UPDATE
      )
      UPDATE public.saas_mp_orders o
      SET
        checkout_url = ${checkoutUrl},
        mp_status = ${remote.status},
        mp_status_detail = ${statusDetail},
        status = 'created',
        creation_lock_id = NULL,
        creation_lock_until = NULL,
        last_error_code = NULL,
        updated_at = NOW()
      FROM locked_invoice i
      WHERE o.invoice_id = i.id
        AND o.gym_id = i.gym_id
        AND o.id = ${localOrderId}::uuid
        AND o.mp_order_id = ${mpOrderId}
        AND i.status IN ('pending', 'overdue')
        AND i.amount = o.amount
        AND o.status = 'creating'
        AND creation_lock_id = ${lockId}::uuid
        AND o.creation_lock_until > NOW()
        AND mp_order_id = ${mpOrderId}
        AND payment_id IS NULL
      RETURNING o.id
    `;

    if (!saved) {
      throw new SaaSMercadoPagoError(
        "SAAS_ORDER_PERSISTENCE_FAILED",
        "No se pudo confirmar el registro de la orden."
      );
    }

    console.info("[SAAS MP ORDER CREATED]", {
      localOrderId,
      mpOrderId,
      invoiceId,
      gymId,
    });

    return {
      orderId: mpOrderId,
      checkoutUrl,
      checkoutMode: "orders",
      reused: false,
    };

  } catch (error) {
    const errorCode =
      error instanceof SaaSMercadoPagoError
        ? error.code
        : "UNCERTAIN_CREATION";

    try {
      await sql`
        WITH locked_invoice AS MATERIALIZED (
          SELECT id, gym_id, status, amount
          FROM public.saas_invoices
          WHERE id = ${invoiceId}::integer
            AND gym_id = ${gymId}::integer
          FOR UPDATE
        )
        UPDATE public.saas_mp_orders o
        SET
          status = 'requires_review',
          creation_lock_id = NULL,
          creation_lock_until = NULL,
          last_error_code = ${errorCode},
          updated_at = NOW()
        FROM locked_invoice i
        WHERE o.invoice_id = i.id
          AND o.gym_id = i.gym_id
          AND o.id = ${localOrderId}::uuid
          AND o.status = 'creating'
          AND creation_lock_id = ${lockId}::uuid
      `;
    } catch {
      console.error("[SAAS MP ORDER REVIEW UPDATE FAILED]", {
        localOrderId,
        errorCode,
      });
    }

    throw error;
  }
}
