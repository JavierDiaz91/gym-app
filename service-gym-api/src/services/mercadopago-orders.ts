import { randomUUID } from "node:crypto";
import { sql } from "../db/neon";
import {
  getMercadoPagoAccessToken,
  getExpectedLiveMode,
} from "./mercadopago-tokens";


interface CreateOrderInput {
  gymId: number;
  memberId: number;
  planId: number;
  subscriptionId: number;
  accessToken: string;
}

export class MercadoPagoOrderError extends Error {
  constructor(
    public readonly code: string,
    message: string
  ) {
    super(message);
    this.name = "MercadoPagoOrderError";
  }
}

// ======================================================
// Validar identificador de Mercado Pago Orders
// ======================================================

function isValidOrderId(orderId: string): boolean {
  return /^ORD[A-Z0-9]{1,97}$/.test(orderId);
}
function validateOrderEnvironment(sellerId: string): void {
  const testMode = process.env.MP_OAUTH_TEST_MODE;

  if (
    (testMode !== "true" && testMode !== "false") ||
    getExpectedLiveMode() !== true
  ) {
    throw new MercadoPagoOrderError(
      "MP_ORDERS_ENVIRONMENT_NOT_ALLOWED",
      "El ambiente de Mercado Pago no es compatible con Orders."
    );
  }

  if (testMode === "true") {
    const allowedSeller =
      process.env.MP_OAUTH_ALLOWED_TEST_SELLER_ID?.trim();

    if (
      !allowedSeller ||
      !/^\d+$/.test(allowedSeller) ||
      sellerId !== allowedSeller
    ) {
      throw new MercadoPagoOrderError(
        "ORDER_ACCOUNT_MISMATCH",
        "El vendedor de prueba no está autorizado."
      );
    }
  }
}
// ======================================================
// Validar URL de Checkout
// ======================================================

function isValidCheckoutUrl(
  checkoutUrl: string,
  mpOrderId: string
): boolean {
  try {
    const url = new URL(checkoutUrl);

    return (
      url.protocol === "https:" &&
      url.hostname === "www.mercadopago.com.ar" &&
      url.port === "" &&
      !url.username &&
      !url.password &&
      url.pathname === "/checkout/v1/redirect" &&
      url.searchParams.get("order_id") === mpOrderId
    );
  } catch {
    return false;
  }
}

// ======================================================
// Consultar una orden en Mercado Pago
// ======================================================

export async function getMercadoPagoOrder(
  mpOrderId: string,
  accessToken: string
) {
  if (!isValidOrderId(mpOrderId)) {
    throw new MercadoPagoOrderError(
      "INVALID_MP_ORDER_ID",
      "El identificador de la orden no es válido."
    );
  }

  if (!accessToken.startsWith("APP_USR-")) {
    throw new MercadoPagoOrderError(
      "INVALID_TOKEN_MODE",
      "La credencial no es compatible con Orders."
    );
  }

  const response = await fetch(
    `https://api.mercadopago.com/v1/orders/${encodeURIComponent(mpOrderId)}`,
    {
      method: "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/json",
      },
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    }
  );

  if (!response.ok) {
    console.warn("[MP ORDER GET]", {
      mpOrderId,
      httpStatus: response.status,
    });

    throw new MercadoPagoOrderError(
      "MP_ORDER_QUERY_FAILED",
      "No se pudo consultar la orden en Mercado Pago."
    );
  }

  const data = await response.json().catch(() => null);

  if (
    !data ||
    typeof data !== "object" ||
    Array.isArray(data) ||
    String(data.id ?? "") !== mpOrderId
  ) {
    throw new MercadoPagoOrderError(
      "INVALID_MP_ORDER_RESPONSE",
      "La respuesta de Mercado Pago es inconsistente."
    );
  }

  console.info("[MP ORDER REMOTE STATE]", {
    mpOrderId,
    status: data.status ?? null,
    statusDetail: data.status_detail ?? null,
    totalAmount: data.total_amount ?? null,
    totalPaidAmount: data.total_paid_amount ?? null,
    hasTotalPaidAmount: Object.prototype.hasOwnProperty.call(data, "total_paid_amount"),
    payments: Array.isArray(data.transactions?.payments)
      ? data.transactions.payments.map((payment: any) => ({
          status: payment.status ?? null,
          statusDetail: payment.status_detail ?? null,
          amount: payment.amount ?? null,
          paidAmount: payment.paid_amount ?? null,
        }))
      : null,
  });

  return data;
}

// ======================================================
// Crear o reutilizar una orden de Mercado Pago
// ======================================================

// Only allow an unpaid new order or an explicitly retryable failed order.
function isZeroOrAbsent(value: unknown): boolean {
  return value == null || ((typeof value === "string" || typeof value === "number") && /^0(?:\.0{1,2})?$/.test(String(value)));
}

function isOrderAvailableForCheckout(order: any): boolean {
  if (!isZeroOrAbsent(order.total_paid_amount)) return false;
  const transactions = order.transactions;
  if (transactions != null && (typeof transactions !== "object" || Array.isArray(transactions))) return false;
  const payments = transactions?.payments;
  if (order.status === "created") {
    return payments == null || (Array.isArray(payments) && payments.length === 0);
  }
  return order.status === "action_required" &&
    order.status_detail === "waiting_retry" &&
    Array.isArray(payments) && payments.length > 0 &&
    payments.every((payment: any) => payment != null &&
      typeof payment === "object" && !Array.isArray(payment) &&
      payment.status === "failed" && isZeroOrAbsent(payment.paid_amount));
}

export async function createMercadoPagoOrder(
  input: CreateOrderInput
) {
  const {
    gymId,
    memberId,
    planId,
    subscriptionId,
    accessToken,
  } = input;

  const applicationId =
    process.env.MP_CLIENT_ID?.trim();

  if (!applicationId || !/^\d+$/.test(applicationId)) {
    throw new MercadoPagoOrderError(
      "MP_CONFIGURATION_ERROR",
      "La aplicación de Mercado Pago no está configurada."
    );
  }

  if (
    ![gymId, memberId, planId, subscriptionId].every(
      (id) => Number.isSafeInteger(id) && id > 0
    )
  ) {
    throw new MercadoPagoOrderError(
      "INVALID_CHECKOUT",
      "Los identificadores del checkout son inválidos."
    );
  }

  if (!accessToken.startsWith("APP_USR-")) {
    throw new MercadoPagoOrderError(
      "INVALID_TOKEN_MODE",
      "Orders requiere credenciales compatibles."
    );
  }

  // ====================================================
  // Obtener el contexto real desde PostgreSQL
  // ====================================================

  const [context] = await sql`
    SELECT
      p.name AS plan_name,
      p.price::numeric(12,2)::text AS amount,
      c.mp_user_id AS seller_id
    FROM public.subscriptions s
    INNER JOIN public.members m
      ON m.id = s.member_id
    INNER JOIN public.membership_plans p
      ON p.id = s.plan_id
    INNER JOIN public.gyms g
      ON g.id = m.gym_id
    INNER JOIN public.tenant_payment_configs c
      ON c.tenant_id = g.id::text
      AND c.provider = 'mercadopago'
    WHERE s.id = ${subscriptionId}
      AND m.id = ${memberId}
      AND p.id = ${planId}
      AND m.gym_id = ${gymId}
      AND p.gym_id = ${gymId}
      AND g.status = 'active'
      AND p.is_active = true
      AND p.access_mode = 'monthly'
      AND s.payment_status = 'pending'
      AND s.status IN ('active', 'scheduled')
      AND s.end_date > public.kivra_today()
      AND c.live_mode = true
      AND c.disconnected_at IS NULL
    LIMIT 1
  `;

  if (!context) {
    throw new MercadoPagoOrderError(
      "INVALID_CHECKOUT_CONTEXT",
      "No existe una membresía válida para este checkout."
    );
  }

  const sellerId = String(context.seller_id ?? "");
  const amount = String(context.amount);
  validateOrderEnvironment(sellerId);

  if (
    !/^\d+$/.test(sellerId) ||
    !/^\d{1,10}\.\d{2}$/.test(amount) ||
    Number(amount) <= 0
  ) {
    throw new MercadoPagoOrderError(
      "INVALID_ORDER_DATA",
      "El vendedor o el importe no son válidos."
    );
  }

  // ====================================================
  // Persistir la intención antes de llamar a Mercado Pago
  // ====================================================

  const externalReference = `kivra-order-${randomUUID()}`;

  // Verify the token belongs to the persisted seller before any POST.
  const accountResponse = await fetch("https://api.mercadopago.com/users/me", {
    headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
    redirect: "error", signal: AbortSignal.timeout(15000),
  });
  const account = await accountResponse.json().catch(() => null);
  if (!accountResponse.ok || String(account?.id ?? "") !== sellerId) {
    throw new MercadoPagoOrderError("ORDER_ACCOUNT_MISMATCH", "La credencial no pertenece al vendedor.");
  }
  const frontendUrl = process.env.FRONTEND_URL?.trim();
  let frontendOrigin: URL;
  try {
    frontendOrigin = new URL(frontendUrl ?? "");
    if (frontendOrigin.protocol !== "https:" || frontendOrigin.username || frontendOrigin.password) {
      throw new Error("Invalid frontend URL");
    }
  } catch {
    throw new MercadoPagoOrderError(
      "INVALID_RETURN_URL",
      "La URL de retorno de Kivra no es válida."
    );
  }

  const returnUrl = new URL("/pagos/retorno", frontendOrigin.origin).toString();

  const payload = {
    type: "online",
    processing_mode: "manual",
    total_amount: amount,
    external_reference: externalReference,
    config: {
      online: {
        success_url: returnUrl,
        failure_url: returnUrl,
        pending_url: returnUrl,
        auto_return: "all",
      },
    },
    items: [{ title: String(context.plan_name), unit_price: amount, quantity: 1 }],
  };
  const inserted = await sql`
    INSERT INTO public.mercadopago_orders (
      gym_id,
      member_id,
      plan_id,
      subscription_id,
      mp_seller_id,
      mp_application_id,
      external_reference,
      amount,
      currency,
      status,
      request_payload
    )
    VALUES (
      ${gymId},
      ${memberId},
      ${planId},
      ${subscriptionId},
      ${sellerId},
      ${applicationId},
      ${externalReference},
      ${amount}::numeric,
      'ARS',
      'creating',
      ${JSON.stringify(payload)}::jsonb
    )
    ON CONFLICT (subscription_id)
    WHERE status IN (
      'creating',
      'created',
      'settling',
      'requires_review'
    )
    DO NOTHING
    RETURNING *
  `;

  let order = inserted[0];

  // ====================================================
  // Recuperar una orden existente
  // ====================================================

  if (!order) {
    const [existingOrder] = await sql`
      SELECT *
      FROM public.mercadopago_orders
      WHERE subscription_id = ${subscriptionId}
        AND status IN (
          'creating',
          'created',
          'settling',
          'requires_review'
        )
      LIMIT 1
    `;

    if (
      !existingOrder ||
      Number(existingOrder.gym_id) !== gymId ||
      Number(existingOrder.member_id) !== memberId ||
      Number(existingOrder.plan_id) !== planId ||
      Number(existingOrder.subscription_id) !== subscriptionId ||
      String(existingOrder.mp_seller_id) !== sellerId ||
      String(existingOrder.mp_application_id) !== applicationId
    ) {
      throw new MercadoPagoOrderError(
        "ORDER_CONTEXT_MISMATCH",
        "La orden existente requiere revisión."
      );
    }

    // ==================================================
    // Verificar y reutilizar un checkout existente
    // ==================================================

    if (
      existingOrder.status === "created" &&
      existingOrder.mp_order_id &&
      existingOrder.checkout_url
    ) {
      const existingMpOrderId =
        String(existingOrder.mp_order_id);

      const existingCheckoutUrl =
        String(existingOrder.checkout_url);

      if (
        !isValidOrderId(existingMpOrderId) ||
        !isValidCheckoutUrl(
          existingCheckoutUrl,
          existingMpOrderId
        )
      ) {
        throw new MercadoPagoOrderError(
          "INVALID_EXISTING_ORDER",
          "La orden existente no es válida."
        );
      }

      // Consultar el estado real en Mercado Pago.

      const remoteOrder = await getMercadoPagoOrder(
        existingMpOrderId,
        accessToken
      );

      const [persistedOrder] = await sql`
        SELECT
          amount,
          currency,
          external_reference
        FROM public.mercadopago_orders
        WHERE id = ${String(existingOrder.id)}::uuid
          AND status = 'created'
      `;

      // Validar que la orden remota coincida
      // con la orden persistida localmente.

      if (
        !persistedOrder ||
        String(remoteOrder.user_id ?? "") !== sellerId ||
        String(
          remoteOrder.integration_data?.application_id ?? ""
        ) !== applicationId ||
        String(remoteOrder.external_reference ?? "") !==
          String(persistedOrder.external_reference) ||
        remoteOrder.type !== "online" ||
        remoteOrder.currency !== persistedOrder.currency ||
        Number(remoteOrder.total_amount) !==
          Number(persistedOrder.amount) ||
        remoteOrder.checkout_url !== existingCheckoutUrl
      ) {
        throw new MercadoPagoOrderError(
          "ORDER_CONTEXT_MISMATCH",
          "La orden requiere revisión."
        );
      }

      // Reutilizar únicamente órdenes creadas
      // que no tengan un importe abonado.

      if (!isOrderAvailableForCheckout(remoteOrder)) {
        throw new MercadoPagoOrderError(
          "ORDER_NOT_AVAILABLE",
          "La orden ya no está disponible para iniciar un pago."
        );
      }

      // Do not overwrite a concurrently settled order.
      const [reusable] = await sql`
        UPDATE public.mercadopago_orders
        SET mp_status = ${String(remoteOrder.status)},
            mp_status_detail = ${remoteOrder.status_detail === "waiting_retry" ? "waiting_retry" : null},
            updated_at = NOW()
        WHERE id = ${String(existingOrder.id)}::uuid
          AND status = 'created' AND payment_id IS NULL
          AND (mp_status IS DISTINCT FROM 'action_required' OR ${String(remoteOrder.status)} = 'action_required')
        RETURNING id
      `;
      if (!reusable) {
        throw new MercadoPagoOrderError("ORDER_NOT_AVAILABLE", "La orden requiere una nueva verificación.");
      }

      console.info("[MP ORDER REUSED]", {
        mpOrderId: existingMpOrderId,
        gymId,
        memberId,
        subscriptionId,
      });

      return {
        id: existingMpOrderId,
        checkout_url: existingCheckoutUrl,
        init_point: existingCheckoutUrl,
        sandbox_init_point: null,
        checkout_mode: "orders",
      };
    }

    if (existingOrder.status !== "creating") {
      throw new MercadoPagoOrderError("ORDER_REQUIRES_REVIEW", "La orden requiere revisión.");
    }
    order = existingOrder;
  }

  // A previously attempted POST is never replayed automatically until
  // the provider's idempotency retention guarantee is established.
  if (String(order.amount) !== amount) {
    throw new MercadoPagoOrderError("ORDER_CONTEXT_MISMATCH", "El importe original requiere revisión.");
  }
  const lockId = randomUUID();
  const [locked] = await sql`
    UPDATE public.mercadopago_orders
    SET creation_lock_id = ${lockId}::uuid,
        creation_lock_until = NOW() + INTERVAL '120 seconds',
        creation_attempts = creation_attempts + 1,
        last_attempt_at = NOW(), updated_at = NOW()
    WHERE id = ${String(order.id)}::uuid AND status = 'creating'
      AND creation_attempts = 0 AND request_payload IS NOT NULL
      AND creation_lock_id IS NULL
    RETURNING *
  `;
  if (!locked) {
    await sql`
      UPDATE public.mercadopago_orders
      SET status = 'requires_review', last_error_code = 'UNCERTAIN_CREATION',
          creation_lock_id = NULL, creation_lock_until = NULL, updated_at = NOW()
      WHERE id = ${String(order.id)}::uuid AND status = 'creating'
        AND (creation_lock_until IS NULL OR creation_lock_until <= NOW())
    `;
    throw new MercadoPagoOrderError("ORDER_CREATION_PENDING", "La creación está pendiente de confirmación o revisión.");
  }

  try {
    const response = await fetch("https://api.mercadopago.com/v1/orders", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json",
        Accept: "application/json", "X-Idempotency-Key": String(locked.idempotency_key),
      },
      body: JSON.stringify(locked.request_payload),
      redirect: "error", signal: AbortSignal.timeout(15000),
    });
    const data = await response.json().catch(() => null);
    const mpOrderId = String(data?.id ?? "");
    if (!response.ok || !isValidOrderId(mpOrderId)) {
      throw new MercadoPagoOrderError("MP_ORDER_CREATION_FAILED", "No se pudo confirmar la creación de la orden.");
    }
    // Persist the remote order identity before requesting
    // additional information from Mercado Pago.
    const [identified] = await sql`
      UPDATE public.mercadopago_orders
      SET mp_order_id = ${mpOrderId},
          updated_at = NOW()
      WHERE id = ${String(locked.id)}::uuid
        AND status = 'creating'
        AND creation_lock_id = ${lockId}::uuid
        AND payment_id IS NULL
        AND (
          mp_order_id IS NULL
          OR mp_order_id = ${mpOrderId}
        )
      RETURNING id
    `;

    if (!identified) {
      throw new MercadoPagoOrderError(
        "ORDER_PERSISTENCE_FAILED",
        "No se pudo guardar el identificador de la orden."
      );
    }
    const remote = await getMercadoPagoOrder(mpOrderId, accessToken);
    const checkoutUrl = String(remote.checkout_url ?? "");
    if (String(remote.user_id ?? "") !== sellerId ||
        String(remote.integration_data?.application_id ?? "") !== applicationId ||
        String(remote.external_reference ?? "") !== String(locked.external_reference) ||
        remote.currency !== "ARS" || remote.type !== "online" ||
        Number(remote.total_amount) !== Number(locked.amount) ||
        !isValidCheckoutUrl(checkoutUrl, mpOrderId)) {
      throw new MercadoPagoOrderError("INVALID_MP_ORDER_RESPONSE", "La orden remota es inconsistente.");
    }
    const [saved] = await sql`
      UPDATE public.mercadopago_orders
      SET mp_order_id = ${mpOrderId}, checkout_url = ${checkoutUrl},
          mp_status = ${String(remote.status)},
          mp_status_detail = ${remote.status_detail ? String(remote.status_detail) : null},
          status = 'created', creation_lock_id = NULL, creation_lock_until = NULL,
          last_error_code = NULL, updated_at = NOW()
      WHERE id = ${String(locked.id)}::uuid AND status = 'creating'
        AND creation_lock_id = ${lockId}::uuid
      RETURNING id
    `;
    if (!saved) throw new MercadoPagoOrderError("ORDER_PERSISTENCE_FAILED", "No se pudo guardar la orden.");
    if (remote.status === "processed" && remote.status_detail === "accredited") {
      await processMercadoPagoOrder(mpOrderId);
      throw new MercadoPagoOrderError("ORDER_NOT_AVAILABLE", "La orden ya fue abonada.");
    }
    if (!isOrderAvailableForCheckout(remote)) {
      throw new MercadoPagoOrderError("ORDER_NOT_AVAILABLE", "La orden no está disponible para iniciar un pago.");
    }
    return { id: mpOrderId, checkout_url: checkoutUrl, init_point: checkoutUrl,
      sandbox_init_point: null, checkout_mode: "orders" };
  } catch (error) {
    await sql`
      UPDATE public.mercadopago_orders
      SET status = 'requires_review', creation_lock_id = NULL, creation_lock_until = NULL,
          last_error_code = ${error instanceof MercadoPagoOrderError ? error.code : "UNCERTAIN_CREATION"},
          updated_at = NOW()
      WHERE id = ${String(locked.id)}::uuid AND status = 'creating'
        AND creation_lock_id = ${lockId}::uuid
    `;
    throw error;
  }
}


// ======================================================
// Procesar y acreditar una orden de Mercado Pago
// ======================================================

export async function processMercadoPagoOrder(
  mpOrderId: string,
  expectedGymId?: number
) {
  if (!isValidOrderId(mpOrderId)) {
    throw new MercadoPagoOrderError(
      "INVALID_MP_ORDER_ID",
      "El identificador de la orden no es válido."
    );
  }

  // Obtener la orden persistida localmente.
  // No confiar en los datos enviados por el webhook.

  const [localOrder] = await sql`
    SELECT
      id,
      gym_id,
      member_id,
      plan_id,
      subscription_id,
      mp_order_id,
      mp_seller_id,
      mp_application_id,
      external_reference,
      amount,
      currency,
      status,
      payment_id,
      last_error_code,
      creation_lock_id,
      creation_lock_until,
      creation_attempts
    FROM public.mercadopago_orders
    WHERE mp_order_id = ${mpOrderId}
      AND (${expectedGymId ?? null}::integer IS NULL OR gym_id = ${expectedGymId ?? null}::integer)
    LIMIT 1
  `;

  const recoverable =
    localOrder?.status === "requires_review" &&
    localOrder.payment_id === null &&
    localOrder.creation_lock_id === null &&
    localOrder.creation_lock_until === null &&
    Number(localOrder.creation_attempts) === 1 &&
    ["MP_ORDER_QUERY_FAILED", "UNCERTAIN_CREATION"].includes(
      String(localOrder.last_error_code)
    );

  if (!localOrder ||
      (!["created", "processed"].includes(String(localOrder.status)) && !recoverable)) {
    console.info("[MP ORDER UNKNOWN]", { mpOrderId });
    return { status: "unknown", paymentId: null };
  }

  const gymId = Number(localOrder.gym_id);
  const sellerId = String(localOrder.mp_seller_id);
  const applicationId = String(
    localOrder.mp_application_id
  );

  if (
    !Number.isSafeInteger(gymId) ||
    gymId <= 0 ||
    !/^\d+$/.test(sellerId) ||
    !/^\d+$/.test(applicationId)
  ) {
    throw new MercadoPagoOrderError(
      "INVALID_LOCAL_ORDER",
      "El contexto de la orden es inválido."
    );
  }

  // Verificar que la cuenta vinculada siga siendo
  // la misma que generó la orden.
  validateOrderEnvironment(sellerId);
  const [config] = await sql`
    SELECT mp_user_id, live_mode
    FROM public.tenant_payment_configs
    WHERE tenant_id = ${String(gymId)}
      AND provider = 'mercadopago'
    LIMIT 1
  `;

  if (
    !config ||
    String(config.mp_user_id) !== sellerId ||
    config.live_mode !== true ||
    process.env.MP_CLIENT_ID?.trim() !== applicationId
  ) {
    throw new MercadoPagoOrderError(
      "ORDER_ACCOUNT_MISMATCH",
      "La cuenta vinculada no coincide con la orden."
    );
  }

  // Obtener la credencial OAuth del gimnasio.

  const accessToken =
    await getMercadoPagoAccessToken(gymId);

  // Consultar directamente la API de Mercado Pago.

  const remoteOrder = await getMercadoPagoOrder(
    mpOrderId,
    accessToken
  );

  // ====================================================
  // Validar identidad y contexto de la orden
  // ====================================================

  if (
    String(remoteOrder.id ?? "") !== mpOrderId ||
    String(remoteOrder.user_id ?? "") !== sellerId ||
    String(
      remoteOrder.integration_data?.application_id ?? ""
    ) !== applicationId ||
    String(remoteOrder.external_reference ?? "") !==
      String(localOrder.external_reference) ||
    remoteOrder.type !== "online" ||
    remoteOrder.currency !== "ARS" ||
    localOrder.currency !== "ARS"
  ) {
    throw new MercadoPagoOrderError(
      "ORDER_CONTEXT_MISMATCH",
      "La orden remota no coincide con la orden local."
    );
  }

  // Convertir importes a centavos sin tolerancias
  // ni comparaciones aproximadas.

  const toCents = (value: unknown): number | null => {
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
  };

  const expectedAmount = toCents(localOrder.amount);
  const totalAmount = toCents(remoteOrder.total_amount);

  if (
    expectedAmount === null ||
    expectedAmount <= 0 ||
    totalAmount !== expectedAmount
  ) {
    throw new MercadoPagoOrderError(
      "ORDER_AMOUNT_MISMATCH",
      "El importe de la orden no coincide."
    );
  }

  // Compare-and-set: never overwrite a concurrently changed order.
  async function recoverLocalOrder(): Promise<void> {
    const checkoutUrl = String(remoteOrder.checkout_url ?? "");
    if (!isValidCheckoutUrl(checkoutUrl, mpOrderId)) {
      throw new MercadoPagoOrderError(
        "INVALID_MP_ORDER_RESPONSE",
        "La URL de la orden remota no es válida."
      );
    }

    const [recovered] = await sql`
      UPDATE public.mercadopago_orders AS o
      SET status = 'created',
          checkout_url = ${checkoutUrl},
          mp_status = ${String(remoteOrder.status)},
          mp_status_detail = ${typeof remoteOrder.status_detail === "string" ? remoteOrder.status_detail : null},
          last_error_code = NULL,
          updated_at = NOW()
      WHERE o.id = ${String(localOrder.id)}::uuid
        AND o.gym_id = ${gymId}
        AND o.mp_order_id = ${mpOrderId}
        AND o.mp_seller_id = ${sellerId}
        AND o.mp_application_id = ${applicationId}
        AND o.external_reference = ${String(localOrder.external_reference)}
        AND o.amount = ${String(localOrder.amount)}::numeric
        AND o.currency = 'ARS'
        AND o.status = 'requires_review'
        AND o.payment_id IS NULL
        AND o.creation_attempts = 1
        AND o.creation_lock_id IS NULL
        AND o.creation_lock_until IS NULL
        AND o.last_error_code = ${String(localOrder.last_error_code)}
        AND o.last_error_code IN ('MP_ORDER_QUERY_FAILED', 'UNCERTAIN_CREATION')
        AND EXISTS (
          SELECT 1 FROM public.tenant_payment_configs c
          WHERE c.tenant_id = o.gym_id::text
            AND c.provider = 'mercadopago'
            AND c.mp_user_id = o.mp_seller_id
            AND c.live_mode = true
            AND c.disconnected_at IS NULL
        )
      RETURNING o.id
    `;
    if (!recovered) {
      throw new MercadoPagoOrderError(
        "ORDER_RECOVERY_CONFLICT",
        "La orden cambió durante la recuperación."
      );
    }
  }

  // ====================================================
  // Procesar únicamente órdenes acreditadas
  // ====================================================

  if (
    remoteOrder.status !== "processed" ||
    remoteOrder.status_detail !== "accredited"
  ) {
    if (recoverable && isOrderAvailableForCheckout(remoteOrder)) {
      await recoverLocalOrder();
    }
    if (remoteOrder.status === "action_required" &&
        remoteOrder.status_detail === "waiting_retry" &&
        isOrderAvailableForCheckout(remoteOrder)) {
      await sql`
        UPDATE public.mercadopago_orders
        SET mp_status = 'action_required', mp_status_detail = 'waiting_retry',
            updated_at = NOW()
        WHERE id = ${String(localOrder.id)}::uuid
          AND status = 'created' AND payment_id IS NULL
      `;
    }
    // Record only the observed processing state; never release the order.
    if (expectedGymId !== undefined && remoteOrder.status === "processing" &&
        remoteOrder.status_detail === "in_process") {
      await sql`
        UPDATE public.mercadopago_orders
        SET mp_status = 'processing', mp_status_detail = 'in_process', updated_at = NOW()
        WHERE id = ${String(localOrder.id)}::uuid
          AND gym_id = ${expectedGymId} AND status = 'created' AND payment_id IS NULL
          AND mp_status IS DISTINCT FROM 'action_required'
      `;
    }
    console.info("[MP ORDER NOT ACCREDITED]", {
      mpOrderId,
      status: remoteOrder.status,
      statusDetail: remoteOrder.status_detail,
    });

    return {
      status: "not_accredited",
      paymentId: null,
      remoteStatus: typeof remoteOrder.status === "string" ? remoteOrder.status : null,
      remoteStatusDetail: typeof remoteOrder.status_detail === "string" ? remoteOrder.status_detail : null,
    };
  }

  // Verificar el importe efectivamente abonado.

  const totalPaidAmount = toCents(
    remoteOrder.total_paid_amount
  );

  if (totalPaidAmount !== expectedAmount) {
    throw new MercadoPagoOrderError(
      "ORDER_PAID_AMOUNT_MISMATCH",
      "El importe abonado no coincide con la orden."
    );
  }

  // ====================================================
  // Identificar la transacción acreditada
  // ====================================================

  const payments = remoteOrder.transactions?.payments;

  if (!Array.isArray(payments)) {
    throw new MercadoPagoOrderError(
      "INVALID_ORDER_TRANSACTIONS",
      "La orden no contiene transacciones válidas."
    );
  }

  const accreditedPayments = payments.filter(
    (payment: any) =>
      payment?.status === "processed" &&
      payment?.status_detail === "accredited"
  );

  // Por ahora Kivra admite una única transacción
  // acreditada por orden.

  if (accreditedPayments.length !== 1) {
    throw new MercadoPagoOrderError(
      "ORDER_REQUIRES_REVIEW",
      "La orden requiere revisión de sus transacciones."
    );
  }

  const payment = accreditedPayments[0];

  const transactionId = String(
    payment.reference_id ?? ""
  );

  if (
    !/^\d{1,30}$/.test(transactionId) ||
    toCents(payment.amount) !== expectedAmount ||
    toCents(payment.paid_amount) !== expectedAmount
  ) {
    throw new MercadoPagoOrderError(
      "INVALID_ORDER_PAYMENT",
      "La transacción acreditada es inconsistente."
    );
  }

  // ====================================================
  // Acreditación atómica en PostgreSQL
  // ====================================================

  if (recoverable) {
    await recoverLocalOrder();
  }

  const [settlement] = await sql`
    SELECT public.settle_gym_mercadopago_order(
      ${mpOrderId}::text,
      ${sellerId}::text,
      ${applicationId}::text,
      ${String(localOrder.external_reference)}::text,
      ${transactionId}::text,
      ${String(localOrder.amount)}::numeric,
      'ARS'::text,
      'processed'::text,
      'accredited'::text
    ) AS payment_id
  `;

  const paymentId = Number(settlement?.payment_id);

  if (
    !Number.isSafeInteger(paymentId) ||
    paymentId <= 0
  ) {
    throw new MercadoPagoOrderError(
      "ORDER_SETTLEMENT_FAILED",
      "No se pudo acreditar el pago."
    );
  }

  console.info("[MP ORDER SETTLED]", {
    mpOrderId,
    gymId,
    memberId: Number(localOrder.member_id),
    subscriptionId: Number(
      localOrder.subscription_id
    ),
    transactionId,
    paymentId,
  });

  return {
    status: "processed",
    paymentId,
  };
}

// Manual reconciliation uses the same authoritative settlement path as webhooks.
export async function reconcileMercadoPagoOrder(
  gymId: number,
  mpOrderId: string
) {
  const testMode = process.env.MP_OAUTH_TEST_MODE;

  if (
    (testMode !== "true" && testMode !== "false") ||
    process.env.MP_ORDER_RECONCILIATION_ENABLED !== "true"
  ) {
    throw new MercadoPagoOrderError(
      "RECONCILIATION_DISABLED",
      "La conciliación no está habilitada."
    );
  }

  if (!Number.isSafeInteger(gymId) || gymId <= 0) {
    throw new MercadoPagoOrderError(
      "INVALID_GYM",
      "El gimnasio no es válido."
    );
  }

  return processMercadoPagoOrder(mpOrderId, gymId);
}
