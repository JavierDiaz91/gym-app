import {
  verifyMercadoPagoTestSeller,
  verifyMercadoPagoProductionSeller,
} from "./mercadopago-account-mode";
import {
  resolveMercadoPagoTokenMode,
} from "./mercadopago-token-mode";
import { randomUUID } from "node:crypto";
import { sql } from "../db/neon";
import {
  encryptMercadoPagoToken,
  decryptMercadoPagoToken,
} from "./mercadopago-crypto";

const REFRESH_MARGIN_MS = 5 * 60 * 1000;
const REFRESH_LOCK_SECONDS = 120;
const REQUEST_TIMEOUT_MS = 15000;

interface MercadoPagoConfig {
  tenant_id: string;
  access_token: string;
  refresh_token: string | null;
  public_key: string | null;
  mp_user_id: string | null;
  token_expires_at: string | null;
  live_mode: boolean | null;
}

interface MercadoPagoTokenResponse {
  access_token: string;
  refresh_token: string;
  public_key?: string;
  user_id: number | string;
  expires_in: number;
  live_mode?: boolean;
}

export class MercadoPagoTokenError extends Error {
  constructor(
    public readonly code: string,
    message: string
  ) {
    super(message);
    this.name = "MercadoPagoTokenError";
  }
}

// ==================================================
// 1. VALIDACION DEL GIMNASIO
// ==================================================

function validateGymId(gymId: number): void {
  if (!Number.isSafeInteger(gymId) || gymId <= 0) {
    throw new MercadoPagoTokenError(
      "INVALID_GYM",
      "Identificador de gimnasio invalido."
    );
  }
}

// ==================================================
// 2. CONSULTA DE CREDENCIALES
// ==================================================

async function getConfig(
  gymId: number
): Promise<MercadoPagoConfig | null> {
  const rows = await sql`
    SELECT
      tenant_id,
      access_token,
      refresh_token,
      public_key,
      mp_user_id,
      token_expires_at,
      live_mode
    FROM public.tenant_payment_configs
    WHERE tenant_id = ${String(gymId)}
      AND provider = 'mercadopago'
    LIMIT 1
  `;

  return (rows[0] as MercadoPagoConfig) ?? null;
}

// ==================================================
// 3. AISLAMIENTO DE AMBIENTES OAUTH
// ==================================================

export function getExpectedLiveMode(): boolean {
  const oauthTestMode =
    process.env.MP_OAUTH_TEST_MODE;

  const requestTestToken =
    process.env.MP_OAUTH_REQUEST_TEST_TOKEN;

  if (
    oauthTestMode !== "true" &&
    oauthTestMode !== "false"
  ) {
    throw new MercadoPagoTokenError(
      "OAUTH_MODE_NOT_CONFIGURED",
      "El ambiente OAuth no esta configurado."
    );
  }

  if (
    requestTestToken !== undefined &&
    requestTestToken !== "true" &&
    requestTestToken !== "false"
  ) {
    throw new MercadoPagoTokenError(
      "OAUTH_NOT_CONFIGURED",
      "El tipo de token OAuth no esta configurado."
    );
  }

  const useOAuthTestToken =
    requestTestToken === undefined
      ? oauthTestMode === "true"
      : requestTestToken === "true";

  if (
    oauthTestMode === "false" &&
    useOAuthTestToken
  ) {
    throw new MercadoPagoTokenError(
      "TOKEN_MODE_MISMATCH",
      "No se permiten tokens sandbox en produccion."
    );
  }

  return !useOAuthTestToken;
}
function validateTokenMode(
  config: MercadoPagoConfig,
  expectedLiveMode: boolean
): void {
  if (
    config.live_mode === null ||
    config.live_mode === undefined
  ) {
    throw new MercadoPagoTokenError(
      "RECONNECT_REQUIRED",
      "El gimnasio debe volver a vincular Mercado Pago."
    );
  }

  if (config.live_mode !== expectedLiveMode) {
    throw new MercadoPagoTokenError(
      "TOKEN_MODE_MISMATCH",
      "Las credenciales pertenecen a otro ambiente."
    );
  }
}

// ==================================================
// 4. VALIDACION DEL VENCIMIENTO
// ==================================================

function isTokenValid(
  config: MercadoPagoConfig
): boolean {
  if (!config.token_expires_at) {
    return false;
  }

  const expiresAt = new Date(
    config.token_expires_at
  ).getTime();

  return (
    Number.isFinite(expiresAt) &&
    expiresAt > Date.now() + REFRESH_MARGIN_MS
  );
}

// ==================================================
// 5. BLOQUEO DE RENOVACIONES CONCURRENTES
// ==================================================

async function acquireRefreshLock(
  gymId: number,
  lockId: string
): Promise<boolean> {
  const rows = await sql`
    UPDATE public.tenant_payment_configs
    SET
      refresh_lock_id = ${lockId}::uuid,
      refresh_lock_until =
        NOW() + (${REFRESH_LOCK_SECONDS} * INTERVAL '1 second')
    WHERE tenant_id = ${String(gymId)}
      AND provider = 'mercadopago'
      AND (
        refresh_lock_until IS NULL
        OR refresh_lock_until <= NOW()
      )
    RETURNING tenant_id
  `;

  return rows.length === 1;
}

async function releaseRefreshLock(
  gymId: number,
  lockId: string
): Promise<void> {
  await sql`
    UPDATE public.tenant_payment_configs
    SET
      refresh_lock_id = NULL,
      refresh_lock_until = NULL
    WHERE tenant_id = ${String(gymId)}
      AND provider = 'mercadopago'
      AND refresh_lock_id = ${lockId}::uuid
  `;
}

// ==================================================
// 6. RENOVACION CON MERCADO PAGO
// ==================================================

async function requestTokenRefresh(
  refreshToken: string,
  expectedLiveMode: boolean
): Promise<MercadoPagoTokenResponse> {
  const clientId = process.env.MP_CLIENT_ID;
  const clientSecret = process.env.MP_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    throw new MercadoPagoTokenError(
      "OAUTH_NOT_CONFIGURED",
      "Mercado Pago OAuth no esta configurado."
    );
  }

  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    grant_type: "refresh_token",
    refresh_token: refreshToken,
  });

  let response: Response;

  try {
    response = await fetch(
      "https://api.mercadopago.com/oauth/token",
      {
        method: "POST",
        headers: {
          "Content-Type":
            "application/x-www-form-urlencoded",
          Accept: "application/json",
        },
        body,
        redirect: "error",
        signal: AbortSignal.timeout(
          REQUEST_TIMEOUT_MS
        ),
      }
    );
  } catch {
    throw new MercadoPagoTokenError(
      "PROVIDER_UNAVAILABLE",
      "No se pudo contactar con Mercado Pago."
    );
  }

  if (!response.ok) {
    const error = await response.json().catch(
      () => null
    );

    if (error?.error === "invalid_grant") {
      throw new MercadoPagoTokenError(
        "RECONNECT_REQUIRED",
        "El gimnasio debe volver a vincular Mercado Pago."
      );
    }

    throw new MercadoPagoTokenError(
      "TOKEN_REFRESH_FAILED",
      `Mercado Pago rechazo la renovacion (${response.status}).`
    );
  }

  const data = (
    await response.json().catch(() => null)
  ) as MercadoPagoTokenResponse | null;

  // Validar la estructura de la respuesta.
  if (
    !data ||
    typeof data.access_token !== "string" ||
    !data.access_token.trim() ||
    typeof data.refresh_token !== "string" ||
    !data.refresh_token.trim() ||
    (
      typeof data.user_id !== "string" &&
      typeof data.user_id !== "number"
    ) ||
    !/^[0-9]+$/.test(String(data.user_id)) ||
    !Number.isFinite(data.expires_in) ||
    data.expires_in <= 0
  ) {
    throw new MercadoPagoTokenError(
      "INVALID_PROVIDER_RESPONSE",
      "Mercado Pago devolvio credenciales invalidas."
    );
  }
  let verifiedTestSeller = false;

  if (process.env.MP_OAUTH_TEST_MODE === "true") {
    await validateTestSeller(
      data.access_token,
      data.user_id
    );

    verifiedTestSeller = true;
  }

  const resolvedLiveMode =
    resolveMercadoPagoTokenMode(
      data.access_token,
      data.live_mode,
      verifiedTestSeller
    );

  if (
    resolvedLiveMode === null ||
    resolvedLiveMode !== expectedLiveMode
  ) {
    throw new MercadoPagoTokenError(
      "TOKEN_MODE_MISMATCH",
      "Las credenciales de Mercado Pago pertenecen a otro ambiente."
    );
  }

  if (process.env.MP_OAUTH_TEST_MODE === "false") {
    await validateProductionSeller(
      data.access_token,
      data.user_id
    );
  }

  return data;
}

// ==================================================
// 7. OBTENCION SEGURA DEL ACCESS TOKEN
// ==================================================
async function validateTestSeller(
  accessToken: string,
  sellerId: unknown
): Promise<void> {
  if (process.env.MP_OAUTH_TEST_MODE !== "true") {
    return;
  }

  try {
    await verifyMercadoPagoTestSeller(
      accessToken,
      String(sellerId ?? "")
    );
  } catch {
    throw new MercadoPagoTokenError(
      "ACCOUNT_MISMATCH",
      "No se pudo verificar el vendedor de prueba autorizado."
    );
  }
}

async function validateProductionSeller(
  accessToken: string,
  sellerId: unknown
): Promise<void> {
  if (process.env.MP_OAUTH_TEST_MODE !== "false") {
    return;
  }

  try {
    await verifyMercadoPagoProductionSeller(
      accessToken,
      String(sellerId ?? "")
    );
  } catch {
    throw new MercadoPagoTokenError(
      "ACCOUNT_MISMATCH",
      "No se pudo verificar el vendedor de produccion."
    );
  }
}

async function validateSellerForEnvironment(
  accessToken: string,
  sellerId: unknown
): Promise<void> {
  if (process.env.MP_OAUTH_TEST_MODE === "true") {
    await validateTestSeller(accessToken, sellerId);
  } else if (process.env.MP_OAUTH_TEST_MODE === "false") {
    await validateProductionSeller(accessToken, sellerId);
  } else {
    throw new MercadoPagoTokenError(
      "OAUTH_MODE_NOT_CONFIGURED",
      "El ambiente OAuth no esta configurado."
    );
  }
}

export async function getMercadoPagoAccessToken(
  gymId: number
): Promise<string> {
  validateGymId(gymId);

  const config = await getConfig(gymId);

  if (!config) {
    throw new MercadoPagoTokenError(
      "ACCOUNT_NOT_CONNECTED",
      "El gimnasio no tiene Mercado Pago vinculado."
    );
  }

  // Determinar el ambiente una sola vez por operacion.
  const expectedLiveMode = getExpectedLiveMode();

  // Validar antes de descifrar cualquier credencial.
  validateTokenMode(config, expectedLiveMode);

     if (isTokenValid(config)) {
    const accessToken = decryptMercadoPagoToken(
      config.access_token,
      gymId,
      "access_token"
    );

    await validateSellerForEnvironment(
      accessToken,
      config.mp_user_id
    );

    return accessToken;
  }

  const lockId = randomUUID();

  const acquired = await acquireRefreshLock(
    gymId,
    lockId
  );

  if (!acquired) {
    throw new MercadoPagoTokenError(
      "REFRESH_IN_PROGRESS",
      "Las credenciales se estan renovando. Reintente."
    );
  }

  try {
    // Consultar nuevamente despues de adquirir el bloqueo.
    const current = await getConfig(gymId);

    if (!current) {
      throw new MercadoPagoTokenError(
        "ACCOUNT_NOT_CONNECTED",
        "El gimnasio no tiene Mercado Pago vinculado."
      );
    }

    // Validar nuevamente el ambiente de las credenciales.
    validateTokenMode(current, expectedLiveMode);

    // Otra operacion podria haber renovado el token.
        if (isTokenValid(current)) {
      const accessToken = decryptMercadoPagoToken(
        current.access_token,
        gymId,
        "access_token"
      );

      await validateSellerForEnvironment(
        accessToken,
        current.mp_user_id
      );

      return accessToken;
    }

    if (!current.refresh_token || !current.mp_user_id) {
      throw new MercadoPagoTokenError(
        "RECONNECT_REQUIRED",
        "El gimnasio debe volver a vincular Mercado Pago."
      );
    }

    const refreshToken = decryptMercadoPagoToken(
      current.refresh_token,
      gymId,
      "refresh_token"
    );

    const renewed = await requestTokenRefresh(
      refreshToken,
      expectedLiveMode
    );

    // Verificar que la cuenta siga siendo la misma.
    if (
      String(renewed.user_id) !==
      String(current.mp_user_id)
    ) {
      throw new MercadoPagoTokenError(
        "ACCOUNT_MISMATCH",
        "La cuenta de Mercado Pago no coincide."
      );
    }

    // Cifrar las nuevas credenciales.
    const encryptedAccess = encryptMercadoPagoToken(
      renewed.access_token,
      gymId,
      "access_token"
    );

    const encryptedRefresh = encryptMercadoPagoToken(
      renewed.refresh_token,
      gymId,
      "refresh_token"
    );

    const expiresAt = new Date(
      Date.now() + renewed.expires_in * 1000
    ).toISOString();

    // Guardar solamente si se mantiene el contexto
    // de cuenta, bloqueo y ambiente autorizado.
    const rows = await sql`
      UPDATE public.tenant_payment_configs
      SET
        access_token = ${encryptedAccess},
        refresh_token = ${encryptedRefresh},
        public_key = COALESCE(
          ${renewed.public_key ?? null},
          public_key
        ),
        token_expires_at = ${expiresAt}::timestamptz,
        updated_at = NOW(),
        refresh_lock_id = NULL,
        refresh_lock_until = NULL
      WHERE tenant_id = ${String(gymId)}
        AND provider = 'mercadopago'
        AND mp_user_id = ${String(current.mp_user_id)}
        AND refresh_lock_id = ${lockId}::uuid
        AND refresh_lock_until > NOW()
        AND live_mode = ${expectedLiveMode}::boolean
      RETURNING tenant_id
    `;

    if (rows.length !== 1) {
      throw new MercadoPagoTokenError(
        "REFRESH_LOCK_LOST",
        "No se pudo confirmar la renovacion de credenciales."
      );
    }

    return renewed.access_token;
  } finally {
    try {
      await releaseRefreshLock(gymId, lockId);
    } catch {
      // El bloqueo tiene vencimiento automatico.
      console.error(
        "No se pudo liberar el bloqueo OAuth del gimnasio:",
        gymId
      );
    }
  }
}
