import { randomBytes, createHash } from "node:crypto";
import { sql } from "../db/neon";

import {
  encryptMercadoPagoPkceVerifier,
  decryptMercadoPagoPkceVerifier,
} from "./mercadopago-crypto";

const STATE_EXPIRATION_MINUTES = 10;

interface OAuthContext {
  gymId: number;
  userId: number;
  sessionVersion: number;
}

interface CreateOAuthStateInput extends OAuthContext {
  browserBinding: string;
}

export interface CreatedOAuthState {
  state: string;
  codeChallenge: string;
}

export interface ConsumedOAuthState extends OAuthContext {
  codeVerifier: string;
  oauthGeneration: number;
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

function hashState(value: string): string {
  return createHash("sha256")
    .update(value, "utf8")
    .digest("hex");
}

function isValidRandomToken(
  value: unknown
): value is string {
  return (
    typeof value === "string" &&
    /^[A-Za-z0-9_-]{43}$/.test(value)
  );
}

export function generateMercadoPagoBrowserBinding(): string {
  return randomBytes(32).toString("base64url");
}

export function generateMercadoPagoPkceChallenge(
  verifier: string
): string {
  if (!isValidRandomToken(verifier)) {
    throw new MercadoPagoOAuthStateError(
      "INVALID_PKCE_VERIFIER",
      "Verificador PKCE invalido."
    );
  }

  return createHash("sha256")
    .update(verifier, "ascii")
    .digest("base64url");
}

function validateInput(input: OAuthContext): void {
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
): Promise<CreatedOAuthState> {
  validateInput(input);

  if (!isValidRandomToken(input.browserBinding)) {
    throw new MercadoPagoOAuthStateError(
      "INVALID_BROWSER_BINDING",
      "Vinculacion del navegador invalida."
    );
  }

  const state = randomBytes(32).toString("base64url");
  const stateHash = hashState(state);

  const browserBindingHash = hashState(
    input.browserBinding
  );

  const codeVerifier =
    randomBytes(32).toString("base64url");

  const codeChallenge =
    generateMercadoPagoPkceChallenge(codeVerifier);

  const encryptedVerifier =
    encryptMercadoPagoPkceVerifier(
      codeVerifier,
      input.gymId,
      stateHash
    );

  const rows = await sql`
    WITH authorized_gym AS MATERIALIZED (
      SELECT
        g.id AS gym_id,
        u.id AS user_id,
        u.session_version,
        g.mp_oauth_generation
      FROM public.users AS u
      INNER JOIN public.gyms AS g
        ON g.id = u.gym_id
      WHERE g.id = ${input.gymId}
        AND u.id = ${input.userId}
        AND u.session_version = ${input.sessionVersion}
        AND u.role = 'admin'
        AND g.status = 'active'
        AND public.kivra_gym_module_enabled(
          g.id,
          'payments'::text,
          'admin'::text
        ) = true
      FOR UPDATE OF g
    )
    INSERT INTO public.mercadopago_oauth_states (
      state_hash,
      browser_binding_hash,
      pkce_verifier_encrypted,
      gym_id,
      user_id,
      session_version,
      mp_oauth_generation,
      expires_at
    )
    SELECT
      ${stateHash},
      ${browserBindingHash},
      ${encryptedVerifier},
      gym_id,
      user_id,
      session_version,
      mp_oauth_generation,
      NOW() + (
        ${STATE_EXPIRATION_MINUTES}
        * INTERVAL '1 minute'
      )
    FROM authorized_gym
    RETURNING state_hash
  `;

  if (rows.length !== 1) {
    throw new MercadoPagoOAuthStateError(
      "OAUTH_NOT_AUTHORIZED",
      "El usuario no puede vincular Mercado Pago."
    );
  }

  return {
    state,
    codeChallenge,
  };
}

export async function consumeMercadoPagoOAuthState(
  state: unknown,
  browserBinding: unknown,
  context: OAuthContext
): Promise<ConsumedOAuthState> {
  validateInput(context);

  if (!isValidRandomToken(state)) {
    throw new MercadoPagoOAuthStateError(
      "INVALID_OAUTH_STATE",
      "Estado OAuth invalido."
    );
  }

  if (!isValidRandomToken(browserBinding)) {
    throw new MercadoPagoOAuthStateError(
      "INVALID_BROWSER_BINDING",
      "Vinculacion del navegador invalida."
    );
  }

  const stateHash = hashState(state);
  const browserBindingHash = hashState(browserBinding);

  const rows = await sql`
    WITH authorized_gym AS MATERIALIZED (
      SELECT
        g.id AS gym_id,
        u.id AS user_id,
        u.session_version,
        g.mp_oauth_generation
      FROM public.users AS u
      INNER JOIN public.gyms AS g
        ON g.id = u.gym_id
      WHERE g.id = ${context.gymId}
        AND u.id = ${context.userId}
        AND u.session_version = ${context.sessionVersion}
        AND u.role = 'admin'
        AND g.status = 'active'
        AND public.kivra_gym_module_enabled(
          g.id,
          'payments'::text,
          'admin'::text
        ) = true
      FOR UPDATE OF g
    )
    UPDATE public.mercadopago_oauth_states AS s
    SET consumed_at = NOW()
    FROM authorized_gym AS a
    WHERE s.state_hash = ${stateHash}
      AND s.browser_binding_hash = ${browserBindingHash}
      AND s.gym_id = a.gym_id
      AND s.user_id = a.user_id
      AND s.session_version = a.session_version
      AND s.mp_oauth_generation = a.mp_oauth_generation
      AND s.consumed_at IS NULL
      AND s.expires_at > NOW()
    RETURNING
      s.gym_id,
      s.user_id,
      s.session_version,
      s.mp_oauth_generation,
      s.pkce_verifier_encrypted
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

  const oauthGeneration = Number(
    row.mp_oauth_generation
  );

  if (
    row.mp_oauth_generation == null ||
    !Number.isSafeInteger(oauthGeneration) ||
    oauthGeneration < 0
  ) {
    throw new MercadoPagoOAuthStateError(
      "INVALID_OAUTH_GENERATION",
      "Generacion de autorizacion invalida."
    );
  }

  let codeVerifier: string;

  try {
    codeVerifier = decryptMercadoPagoPkceVerifier(
      row.pkce_verifier_encrypted,
      result.gymId,
      stateHash
    );
  } catch {
    throw new MercadoPagoOAuthStateError(
      "PKCE_VERIFIER_REJECTED",
      "No se pudo recuperar la autorizacion PKCE."
    );
  }

  return {
    ...result,
    codeVerifier,
    oauthGeneration,
  };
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