
import { randomUUID } from "node:crypto";
import { sql } from "../db/neon";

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

  return data;
}

// ======================================================
// Crear o reutilizar una orden de Mercado Pago
// ======================================================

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
      AND s.end_date > CURRENT_DATE
      AND c.live_mode = true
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
      status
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
      'creating'
    )
    ON CONFLICT (subscription_id)
    WHERE status IN (
      'creating',
      'created',
      'requires_review'
    )
    DO NOTHING
    RETURNING *
  `;

  const order = inserted[0];

  // ====================================================
  // Recuperar una orden existente
  // ====================================================

  if (!order) {
    const [existingOrder] = await sql`
      SELECT
        id,
        gym_id,
        member_id,
        plan_id,
        subscription_id,
        mp_seller_id,
        mp_application_id,
        mp_order_id,
        checkout_url,
        status
      FROM public.mercadopago_orders
      WHERE subscription_id = ${subscriptionId}
        AND status IN (
          'creating',
          'created',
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

      if (
        remoteOrder.status !== "created" ||
        !["0", "0.00"].includes(
          String(remoteOrder.total_paid_amount ?? "")
        )
      ) {
        throw new MercadoPagoOrderError(
          "ORDER_NOT_AVAILABLE",
          "La orden ya no está disponible para iniciar un pago."
        );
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

    // Una orden incierta no debe generar otro cobro.

    if (existingOrder.status === "creating") {
      throw new MercadoPagoOrderError(
        "ORDER_CREATION_PENDING",
        "Existe una orden cuya creación debe confirmarse."
      );
    }

    throw new MercadoPagoOrderError(
      "ORDER_REQUIRES_REVIEW",
      "La orden requiere revisión antes de continuar."
    );
  }

  // ====================================================
  // Crear una nueva orden mediante Mercado Pago Orders
  // ====================================================

  const response = await fetch(
    "https://api.mercadopago.com/v1/orders",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
        Accept: "application/json",
        "X-Idempotency-Key": String(
          order.idempotency_key
        ),
      },
      body: JSON.stringify({
        type: "online",
        processing_mode: "manual",
        total_amount: amount,
        external_reference: order.external_reference,
        items: [
          {
            title: String(context.plan_name),
            unit_price: amount,
            quantity: 1,
          },
        ],
      }),
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    }
  );

  const data = await response.json().catch(() => null);

  if (!response.ok || !data) {
    console.error("[MP ORDER CREATE]", {
      localOrderId: order.id,
      httpStatus: response.status,
    });

    throw new MercadoPagoOrderError(
      "MP_ORDER_CREATION_FAILED",
      "No se pudo confirmar la creación de la orden."
    );
  }

  // ====================================================
  // Validar la respuesta de Mercado Pago
  // ====================================================

  const mpOrderId = String(data.id ?? "");
  const checkoutUrl = String(data.checkout_url ?? "");

  if (
    !isValidOrderId(mpOrderId) ||
    !isValidCheckoutUrl(checkoutUrl, mpOrderId) ||
    String(data.user_id ?? "") !== sellerId ||
    String(data.external_reference ?? "") !==
      String(order.external_reference) ||
    String(data.integration_data?.application_id ?? "") !==
      applicationId ||
    data.currency !== "ARS" ||
    Number(data.total_amount) !== Number(amount) ||
    data.status !== "created"
  ) {
    throw new MercadoPagoOrderError(
      "INVALID_MP_ORDER_RESPONSE",
      "Mercado Pago devolvió una orden inconsistente."
    );
  }

  // ====================================================
  // Guardar la orden confirmada en PostgreSQL
  // ====================================================

  const [savedOrder] = await sql`
    UPDATE public.mercadopago_orders
    SET
      mp_order_id = ${mpOrderId},
      checkout_url = ${checkoutUrl},
      mp_status = ${String(data.status)},
      mp_status_detail = ${
        data.status_detail
          ? String(data.status_detail)
          : null
      },
      status = 'created',
      updated_at = NOW()
    WHERE id = ${String(order.id)}::uuid
      AND status = 'creating'
    RETURNING
      id,
      mp_order_id,
      checkout_url
  `;

  if (!savedOrder) {
    throw new MercadoPagoOrderError(
      "ORDER_PERSISTENCE_FAILED",
      "No se pudo confirmar el registro de la orden."
    );
  }

  console.info("[MP ORDER CREATED]", {
    localOrderId: savedOrder.id,
    mpOrderId,
    gymId,
    memberId,
    subscriptionId,
  });

  // Mantener compatibilidad con el frontend existente.

  return {
    id: mpOrderId,
    checkout_url: checkoutUrl,
    init_point: checkoutUrl,
    sandbox_init_point: null,
    checkout_mode: "orders",
  };
}
