import { randomBytes, createHash } from "node:crypto";
import { sql } from "../db/neon";

const STATE_EXPIRATION_MINUTES = 10;

interface CreateOAuthStateInput {
  gymId: number;
  userId: number;
  sessionVersion: number;
}

export interface ConsumedOAuthState {
  gymId: number;
  userId: number;
  sessionVersion: number;
}

export class MercadoPagoOAuthStateError extends Error {
  constructor(
    public readonly code: string,
    message: string
  ) {
    super(message);
    this.name = "MercadoPagoOAuthStateError";
  }
}

function hashState(state: string): string {
  return createHash("sha256")
    .update(state, "utf8")
    .digest("hex");
}

function validateInput(
  input: CreateOAuthStateInput
): void {
  if (
    !Number.isSafeInteger(input.gymId) ||
    input.gymId <= 0 ||
    !Number.isSafeInteger(input.userId) ||
    input.userId <= 0 ||
    !Number.isSafeInteger(input.sessionVersion) ||
    input.sessionVersion < 0
  ) {
    throw new MercadoPagoOAuthStateError(
      "INVALID_OAUTH_CONTEXT",
      "Contexto de autorizacion invalido."
    );
  }
}

export async function createMercadoPagoOAuthState(
  input: CreateOAuthStateInput
): Promise<string> {
  validateInput(input);

  const state = randomBytes(32).toString("base64url");
  const stateHash = hashState(state);

  const rows = await sql`
    INSERT INTO public.mercadopago_oauth_states (
      state_hash,
      gym_id,
      user_id,
      session_version,
      expires_at
    )
    SELECT
      ${stateHash},
      g.id,
      u.id,
      u.session_version,
      NOW() + (
        ${STATE_EXPIRATION_MINUTES}
        * INTERVAL '1 minute'
      )
    FROM public.users AS u
    INNER JOIN public.gyms AS g
      ON g.id = ${input.gymId}
    WHERE u.id = ${input.userId}
      AND u.session_version = ${input.sessionVersion}
      AND u.role = 'admin'
    AND u.gym_id = g.id
    AND g.status = 'active'
    RETURNING state_hash
  `;

  if (rows.length !== 1) {
    throw new MercadoPagoOAuthStateError(
      "OAUTH_NOT_AUTHORIZED",
      "El usuario no puede vincular Mercado Pago."
    );
  }

  return state;
}

export async function consumeMercadoPagoOAuthState(
  state: unknown
): Promise<ConsumedOAuthState> {
  if (
    typeof state !== "string" ||
    !/^[A-Za-z0-9_-]{43}$/.test(state)
  ) {
    throw new MercadoPagoOAuthStateError(
      "INVALID_OAUTH_STATE",
      "Estado OAuth invalido."
    );
  }

  const stateHash = hashState(state);

  const rows = await sql`
  UPDATE public.mercadopago_oauth_states AS s
  SET consumed_at = NOW()
  FROM public.users AS u
  INNER JOIN public.gyms AS g
    ON g.id = u.gym_id
  WHERE s.state_hash = ${stateHash}
    AND s.consumed_at IS NULL
    AND s.expires_at > NOW()
    AND u.id = s.user_id
    AND u.session_version = s.session_version
    AND u.role = 'admin'
    AND u.gym_id = s.gym_id
    AND g.status = 'active'
  RETURNING
    s.gym_id,
    s.user_id,
    s.session_version
`;

  if (rows.length !== 1) {
    throw new MercadoPagoOAuthStateError(
      "OAUTH_STATE_REJECTED",
      "Autorizacion invalida, vencida o utilizada."
    );
  }

  const row = rows[0];

  const result = {
    gymId: Number(row.gym_id),
    userId: Number(row.user_id),
    sessionVersion: Number(row.session_version),
  };

  validateInput(result);

  return result;
}

export async function cleanupMercadoPagoOAuthStates():
  Promise<number> {
  const rows = await sql`
    DELETE FROM public.mercadopago_oauth_states
    WHERE expires_at < NOW() - INTERVAL '24 hours'
    RETURNING state_hash
  `;

  return rows.length;
}