import { sql } from "../db/neon";

export type MercadoPagoPreferenceContext = {
  gymId: number;
  generation: number;
  sellerId: string | null;
  disconnected: boolean;
};

export type MercadoPagoPreferenceReservationResult =
  | "RESERVED"
  | "INVALID_CONTEXT"
  | "INVALID_GYM"
  | "AUTHORIZATION_CHANGED"
  | "ACCOUNT_DISCONNECTED"
  | "ACCOUNT_NOT_CONNECTED"
  | "ACCOUNT_CHANGED"
  | "INVALID_CHECKOUT_CONTEXT"
  | "PREFERENCE_PENDING";

export type MercadoPagoPreferenceStatus =
  | "created"
  | "failed"
  | "requires_review";

export type ReserveMercadoPagoPreferenceInput = {
  operationId: string;
  gymId: number;
  memberId: number;
  planId: number;
  subscriptionId: number;
  expectedGeneration: number;
  expectedSellerId: string | null;
  useTestCredentials: boolean;
  externalReference: string;
};

export type CompleteMercadoPagoPreferenceInput = {
  operationId: string;
  gymId: number;
  status: MercadoPagoPreferenceStatus;
  preferenceId: string | null;
};

const reservationResults =
  new Set<MercadoPagoPreferenceReservationResult>([
    "RESERVED",
    "INVALID_CONTEXT",
    "INVALID_GYM",
    "AUTHORIZATION_CHANGED",
    "ACCOUNT_DISCONNECTED",
    "ACCOUNT_NOT_CONNECTED",
    "ACCOUNT_CHANGED",
    "INVALID_CHECKOUT_CONTEXT",
    "PREFERENCE_PENDING",
  ]);

function isValidId(value: number): boolean {
  return (
    Number.isSafeInteger(value) &&
    value > 0 &&
    value <= 2147483647
  );
}

function isValidGeneration(value: number): boolean {
  return (
    Number.isSafeInteger(value) &&
    value >= 0 &&
    value <= 2147483647
  );
}

function isValidUuid(value: string): boolean {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      value
    )
  );
}

// Obtener el contexto actual de autorizacion.
export async function getMercadoPagoPreferenceContext(
  gymId: number
): Promise<MercadoPagoPreferenceContext | null> {
  if (!isValidId(gymId)) {
    return null;
  }

  const rows = await sql`
    SELECT
      g.id AS gym_id,
      g.mp_oauth_generation,
      c.mp_user_id,
      c.disconnected_at
    FROM public.gyms g
    LEFT JOIN public.tenant_payment_configs c
      ON c.tenant_id = g.id::text
      AND c.provider = 'mercadopago'
    WHERE g.id = ${gymId}
      AND g.status = 'active'
    LIMIT 2
  `;

  if (rows.length !== 1) {
    return null;
  }

  const row = rows[0];

  const generation = Number(
    row.mp_oauth_generation
  );

  if (!isValidGeneration(generation)) {
    throw new Error(
      "Invalid Mercado Pago OAuth generation"
    );
  }

  const sellerId =
    row.mp_user_id == null
      ? null
      : String(row.mp_user_id);

  return {
    gymId,
    generation,
    sellerId,
    disconnected: row.disconnected_at != null,
  };
}

// Reservar antes de enviar la solicitud a Mercado Pago.
export async function reserveMercadoPagoPreferenceOperation(
  input: ReserveMercadoPagoPreferenceInput
): Promise<MercadoPagoPreferenceReservationResult> {
  if (
    !isValidUuid(input.operationId) ||
    !isValidId(input.gymId) ||
    !isValidId(input.memberId) ||
    !isValidId(input.planId) ||
    !isValidId(input.subscriptionId) ||
    !isValidGeneration(input.expectedGeneration) ||
    typeof input.useTestCredentials !== "boolean" ||
    typeof input.externalReference !== "string" ||
    !input.externalReference.trim()
  ) {
    return "INVALID_CONTEXT";
  }

  if (
    !input.useTestCredentials &&
    (
      input.expectedSellerId == null ||
      !/^\d+$/.test(input.expectedSellerId)
    )
  ) {
    return "ACCOUNT_NOT_CONNECTED";
  }

  const rows = await sql`
    SELECT public.reserve_mp_preference_operation(
      ${input.operationId}::uuid,
      ${input.gymId}::integer,
      ${input.memberId}::integer,
      ${input.planId}::integer,
      ${input.subscriptionId}::integer,
      ${input.expectedGeneration}::integer,
      ${input.expectedSellerId}::text,
      ${input.useTestCredentials}::boolean,
      ${input.externalReference}::text
    ) AS result
  `;

  const result = rows[0]?.result as
    MercadoPagoPreferenceReservationResult;

  if (
    rows.length !== 1 ||
    !reservationResults.has(result)
  ) {
    throw new Error(
      "Unexpected Mercado Pago preference reservation result"
    );
  }

  return result;
}

// Registrar el resultado definitivo o incierto.
export async function completeMercadoPagoPreferenceOperation(
  input: CompleteMercadoPagoPreferenceInput
): Promise<void> {
  if (
    !isValidUuid(input.operationId) ||
    !isValidId(input.gymId)
  ) {
    throw new Error(
      "Invalid Mercado Pago preference operation"
    );
  }

  if (
    input.status !== "created" &&
    input.status !== "failed" &&
    input.status !== "requires_review"
  ) {
    throw new Error(
      "Invalid Mercado Pago preference status"
    );
  }

  if (
    input.status === "created" &&
    (
      typeof input.preferenceId !== "string" ||
      !input.preferenceId.trim()
    )
  ) {
    throw new Error(
      "Missing Mercado Pago preference ID"
    );
  }

  if (
    input.status === "failed" &&
    input.preferenceId !== null
  ) {
    throw new Error(
      "Unexpected Mercado Pago preference ID"
    );
  }

  const rows = await sql`
    SELECT public.complete_mp_preference_operation(
      ${input.operationId}::uuid,
      ${input.gymId}::integer,
      ${input.status}::text,
      ${input.preferenceId}::text
    ) AS result
  `;

  if (
    rows.length !== 1 ||
    rows[0]?.result !== "UPDATED"
  ) {
    throw new Error(
      "Mercado Pago preference operation could not be completed"
    );
  }
}