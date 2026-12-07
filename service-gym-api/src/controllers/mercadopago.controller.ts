import {
  createMercadoPagoOrder,
  processMercadoPagoOrder,
  MercadoPagoOrderError,
} from "../services/mercadopago-orders";
import { Request, Response } from "express";
import {
  InvalidWebhookSignatureError,
  WebhookSignatureValidator,
} from "mercadopago";
import { sql } from "../db/neon";
import { AuthenticatedRequest, getRequestGymId } from "../middlewares/auth";

import {
  createMercadoPagoOAuthState,
  consumeMercadoPagoOAuthState,
  MercadoPagoOAuthStateError,
} from "../services/mercadopago-oauth-state";

import {
  encryptMercadoPagoToken,
} from "../services/mercadopago-crypto";

import {
  getMercadoPagoAccessToken,
  MercadoPagoTokenError,
  getExpectedLiveMode,
} from "../services/mercadopago-tokens";

import {
  resolveMercadoPagoTokenMode,
} from "../services/mercadopago-token-mode";

import {
  verifyMercadoPagoTestSeller,
  verifyMercadoPagoProductionSeller,
} from "../services/mercadopago-account-mode";

import { randomUUID } from "node:crypto";

import {
  getMercadoPagoPreferenceContext,
  reserveMercadoPagoPreferenceOperation,
  completeMercadoPagoPreferenceOperation,
} from "../services/mercadopago-preferences";

function getMercadoPagoCheckoutApi(): "preferences" | "orders" {
  const mode = process.env.MP_CHECKOUT_API?.trim();

  if (mode === undefined || mode === "preferences") {
    return "preferences";
  }

  if (mode === "orders") {
    if (getExpectedLiveMode() !== true) {
      throw new MercadoPagoOrderError(
        "MP_ORDERS_ENVIRONMENT_NOT_ALLOWED",
        "Orders requiere credenciales OAuth compatibles."
      );
    }

    return "orders";
  }

  throw new MercadoPagoOrderError(
    "MP_CHECKOUT_API_INVALID",
    "La API de checkout configurada no es válida."
  );
}

function useTestCredentialsForTenant(
  tenantId: string
): boolean {
  const testTenantId = String(
    process.env.MP_TEST_TENANT_ID || ""
  ).trim();

  return (
    process.env.MP_OAUTH_TEST_MODE === "true" &&
    process.env.MP_USE_TEST_CREDENTIALS === "true" &&
    /^\d+$/.test(testTenantId) &&
    testTenantId === String(tenantId)
  );
}

function getTestAccessToken(): string | null {
  const token = String(process.env.MP_TEST_ACCESS_TOKEN || "").trim();
  return token || null;
}

function getTestSellerUserId(): string | null {
  const userId = String(process.env.MP_TEST_SELLER_USER_ID || "").trim();
  return userId || null;
}

function getWebhookSecrets(): string[] {
  const oauthTestMode = process.env.MP_OAUTH_TEST_MODE;

  if (oauthTestMode !== "true" && oauthTestMode !== "false") {
    throw new Error(
      "El ambiente OAuth de Mercado Pago no esta configurado."
    );
  }

  const secretName =
    oauthTestMode === "true"
      ? "MP_WEBHOOK_SECRET_TEST"
      : "MP_WEBHOOK_SECRET_PROD";

  const secret = String(
    process.env[secretName] || ""
  ).trim();

  if (!secret) {
    throw new Error(
      `Debe configurarse ${secretName}.`
    );
  }

  return [secret];
}

// Keep the original signed timestamp unchanged for SDK verification.
function verifyWebhookTimestamp(xSignature: string): string | undefined {
  const timestamps: string[] = [];

  for (const part of xSignature.split(",")) {
    const separator = part.indexOf("=");
    const key = (separator === -1 ? part : part.slice(0, separator))
      .trim().toLowerCase();
    if (key === "ts") {
      timestamps.push(separator === -1 ? "" : part.slice(separator + 1).trim());
    }
  }

  if (timestamps.length !== 1) {
    return timestamps.length === 0 ? "MissingTimestamp" : "DuplicateTimestamp";
  }

  const timestamp = timestamps[0];
  if (!/^[1-9]\d{9}(?:\d{3})?$/.test(timestamp)) {
    return "InvalidTimestamp";
  }

  const timestampMs = Number(timestamp) * (timestamp.length === 10 ? 1000 : 1);
  const ageMs = Date.now() - timestampMs;
  const maxAge = process.env.MP_WEBHOOK_MAX_AGE_SECONDS;

  if (maxAge !== undefined &&
      (!/^[1-9]\d{0,7}$/.test(maxAge) || Number(maxAge) > 2592000)) {
    throw new Error("Invalid MP_WEBHOOK_MAX_AGE_SECONDS configuration.");
  }

  if (ageMs < -300_000) {
    return "TimestampInFuture";
  }
  if (maxAge !== undefined && ageMs > Number(maxAge) * 1000) {
    return "TimestampOutOfTolerance";
  }

  return undefined;
}

function verifyWebhookSignature(req: Request): {
  valid: boolean;
  reason?: string;
} {
  const xSignature = String(req.header("x-signature") || "").trim();
  const xRequestId = String(req.header("x-request-id") || "").trim();
  const rawDataId = req.query["data.id"];

  if (
    typeof rawDataId !== "string" ||
    !/^(?:\d{1,30}|ORD[A-Z0-9]{1,97})$/.test(rawDataId)
  ) {
    return { valid: false, reason: "InvalidDataId" };
  }

  const queryDataId = rawDataId.toLowerCase();
  if (!xSignature || !xRequestId) {
    return {
      valid: false,
      reason: !xSignature ? "MissingSignatureHeader" : "MissingRequestId",
    };
  }

  let lastReason = "SignatureMismatch";

  for (const secret of getWebhookSecrets()) {
    try {
      WebhookSignatureValidator.validate({
        xSignature,
        xRequestId,
        dataId: queryDataId,
        secret,
      });

      const timestampReason = verifyWebhookTimestamp(xSignature);
      if (timestampReason) {
        return { valid: false, reason: timestampReason };
      }

      return { valid: true };
    } catch (error) {
      if (error instanceof InvalidWebhookSignatureError) {
        lastReason = error.reason;
        continue;
      }
      throw error;
    }
  }

  return { valid: false, reason: lastReason };
}

function getOAuthRedirectUri(): string | null {
  const value = process.env.MP_OAUTH_REDIRECT_URI?.trim();
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password ||
        url.search || url.hash || url.pathname !== "/api/mercadopago/callback") {
      return null;
    }
    return value;
  } catch {
    return null;
  }
}

export const connectMercadoPago = async (
  req: AuthenticatedRequest,
  res: Response
) => {
  res.setHeader("Cache-Control", "no-store");
  try {
    if (!req.auth) {
      return res.status(401).json({
        error: "Autenticación requerida.",
      });
    }

    if (req.auth.role !== "admin") {
      return res.status(403).json({
        code: "FORBIDDEN",
        error: "Solo el administrador del gimnasio puede vincular Mercado Pago.",
      });
    }

    if (req.auth.gymStatus !== "active") {
      return res.status(403).json({
        code: "TENANT_SUSPENDED",
        error: "El gimnasio no está activo.",
      });
    }

    const gymId = req.auth.gymId;

    if (
      gymId === null ||
      !Number.isSafeInteger(gymId) ||
      gymId <= 0
    ) {
      return res.status(400).json({
        error: "Gimnasio inválido.",
      });
    }

    const clientId = process.env.MP_CLIENT_ID;
    const clientSecret = process.env.MP_CLIENT_SECRET;
    const redirectUri = getOAuthRedirectUri();

    if (!clientId || !clientSecret || !redirectUri) {
      return res.status(500).json({
        success: false,
        code: "MP_CONFIGURATION_ERROR",
        error: "La integración con Mercado Pago no está configurada.",
      });
    }

    // Validar el ambiente OAuth antes de crear el estado.
    const oauthTestMode = process.env.MP_OAUTH_TEST_MODE;

    if (
      oauthTestMode !== "true" &&
      oauthTestMode !== "false"
    ) {
      return res.status(503).json({
        success: false,
        code: "OAUTH_MODE_NOT_CONFIGURED",
        error: "El ambiente OAuth de Mercado Pago no está configurado.",
      });
    }
    const browserBinding = req.body?.browserBinding;
    if (typeof browserBinding !== "string" ||
        !/^[A-Za-z0-9_-]{43}$/.test(browserBinding)) {
      return res.status(400).json({
        success: false,
        code: "INVALID_BROWSER_BINDING",
        error: "Vinculacion del navegador invalida.",
      });
    }

    const { state, codeChallenge } = await createMercadoPagoOAuthState({
      gymId,
      userId: req.auth.userId,
      sessionVersion: req.auth.sessionVersion,
      browserBinding,
    });

    const authorizationUrl = new URL(
      "https://auth.mercadopago.com/authorization"
    );

    authorizationUrl.search = new URLSearchParams({
  client_id: clientId,
  response_type: "code",
  platform_id: "mp",
  state,
  redirect_uri: redirectUri,
  code_challenge: codeChallenge,
  code_challenge_method: "S256",
}).toString();

    res.setHeader("Cache-Control", "no-store");

    return res.status(200).json({
      success: true,
      authorizationUrl: authorizationUrl.toString(),
    });

  } catch (error) {
    if (error instanceof MercadoPagoOAuthStateError) {
      return res.status(403).json({
        success: false,
        code: error.code,
        error: error.message,
      });
    }

    console.error(
      "[MP OAUTH CONNECT]",
      error instanceof Error
        ? error.name
        : "UnknownError"
    );

    return res.status(500).json({
      success: false,
      error: "No se pudo iniciar la vinculación.",
    });
  }
};


export const mercadoPagoCallback = async (
  req: AuthenticatedRequest,
  res: Response
) => {
  const { code, state, error, browserBinding } = req.body ?? {};

  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "no-referrer");

  const fail = (status: number, code: string) => {
  console.warn("[MP OAUTH CALLBACK REJECTED]", {
    status,
    code,
  });

  return res.status(status).json({
    success: false,
    code,
  });
};

  const auth = req.auth;
  if (!auth) return fail(401, "authentication_required");
  if (auth.role !== "admin" || auth.gymStatus !== "active" ||
      auth.gymId === null || !Number.isSafeInteger(auth.gymId) ||
      auth.gymId <= 0) {
    return fail(403, "forbidden");
  }

  if (error) return fail(400, "access_denied");
  if (typeof code !== "string" || !code.trim() ||
      typeof state !== "string" || !state.trim()) {
    return fail(400, "invalid_oauth_response");
  }

  try {
    const redirectUri = getOAuthRedirectUri();
    const clientId = process.env.MP_CLIENT_ID;
    const clientSecret = process.env.MP_CLIENT_SECRET;

    if (!redirectUri || !clientId || !clientSecret) {
      return fail(500, "configuration_error");
    }

    // Validar el ambiente antes de consumir OAuth State.
    const oauthTestMode = process.env.MP_OAUTH_TEST_MODE;

    if (
      oauthTestMode !== "true" &&
      oauthTestMode !== "false"
    ) {
      return fail(503, "oauth_mode_not_configured");
    }

    const requestTestToken =
  process.env.MP_OAUTH_REQUEST_TEST_TOKEN;

if (
  requestTestToken !== undefined &&
  requestTestToken !== "true" &&
  requestTestToken !== "false"
) {
  return fail(503, "oauth_token_mode_not_configured");
}

const useOAuthTestToken =
  requestTestToken === undefined
    ? oauthTestMode === "true"
    : requestTestToken === "true";

if (oauthTestMode === "false" && useOAuthTestToken) {
  return fail(503, "oauth_token_mode_not_allowed");
}

    // Consumir el estado solamente cuando la
    // configuracion OAuth es valida.
    const stateData = await consumeMercadoPagoOAuthState(
      state,
      browserBinding,
      {
        gymId: auth.gymId,
        userId: auth.userId,
        sessionVersion: auth.sessionVersion,
      }
    );

    const gymId = stateData.gymId;
    const response = await fetch(
  "https://api.mercadopago.com/oauth/token",
  {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      client_secret: clientSecret,
      client_id: clientId,
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
      code_verifier: stateData.codeVerifier,
      test_token: useOAuthTestToken,
    }),
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  }
);

    if (!response.ok) {
      console.error(
        "[MP OAUTH CALLBACK] Token exchange failed:",
        response.status
      );

      return fail(502, "token_exchange_failed");
    }

    const data = await response.json().catch(() => null);
    console.info("[MP OAUTH RESPONSE METADATA]", {
  responseFields: data ? Object.keys(data) : [],
  tokenPrefix:
    typeof data?.access_token === "string"
      ? data.access_token.startsWith("TEST-")
        ? "TEST"
        : data.access_token.startsWith("APP_USR-")
          ? "APP_USR"
          : "UNKNOWN"
      : "MISSING",
  tokenType:
    data?.token_type === "bearer"
      ? "bearer"
      : "other_or_missing",
  hasLiveMode:
    data !== null &&
    Object.prototype.hasOwnProperty.call(data, "live_mode"),
  requestedTestToken: useOAuthTestToken,
});
    if (
      !data ||
      typeof data.access_token !== "string" ||
      !data.access_token.trim() ||
      typeof data.refresh_token !== "string" ||
      !data.refresh_token.trim() ||
      !/^\d+$/.test(String(data.user_id ?? "")) ||
      !Number.isFinite(data.expires_in) ||
      data.expires_in <= 0
    ) {
      return fail(502, "invalid_token_response");
    }

        let verifiedTestSeller = false;

    // Verificar la identidad del vendedor en DEV.
    if (oauthTestMode === "true") {
      try {
        await verifyMercadoPagoTestSeller(
          data.access_token,
          String(data.user_id)
        );

        verifiedTestSeller = true;
      } catch {
        console.warn(
          "[MP OAUTH CALLBACK] Test seller verification failed."
        );

        return fail(
          403,
          "oauth_test_seller_not_authorized"
        );
      }
    }

    // Validar el modo de la credencial OAuth.
    const resolvedLiveMode =
      resolveMercadoPagoTokenMode(
        data.access_token,
        data.live_mode,
        verifiedTestSeller
      );

    if (
  resolvedLiveMode === null ||
  resolvedLiveMode !== !useOAuthTestToken
) {
  return fail(
    502,
    "oauth_token_mode_mismatch"
  );
}

// Verificar la identidad del vendedor en PROD.
if (oauthTestMode === "false") {
  try {
    await verifyMercadoPagoProductionSeller(
      data.access_token,
      String(data.user_id)
    );
  } catch {
    console.warn(
      "[MP OAUTH CALLBACK] Production seller verification failed."
    );

    return fail(
      403,
      "oauth_production_seller_not_authorized"
    );
  }
}
    const encryptedAccessToken =
      encryptMercadoPagoToken(
        data.access_token,
        gymId,
        "access_token"
      );

    const encryptedRefreshToken =
      encryptMercadoPagoToken(
        data.refresh_token,
        gymId,
        "refresh_token"
      );

    const tokenExpiresAt = new Date(
      Date.now() + data.expires_in * 1000
    ).toISOString();

    const publicKey =
      typeof data.public_key === "string"
        ? data.public_key
        : null;

    // Verificar nuevamente el contexto de autorización
    // antes de guardar las credenciales.

const rows = await sql`
  WITH authorized_gym AS MATERIALIZED (
    SELECT g.id
    FROM public.users AS u
    INNER JOIN public.gyms AS g
      ON g.id = u.gym_id
    WHERE u.id = ${stateData.userId}
      AND u.session_version = ${stateData.sessionVersion}
      AND u.role = 'admin'
      AND u.gym_id = ${gymId}
      AND g.status = 'active'
      AND g.mp_oauth_generation = ${stateData.oauthGeneration}
      AND public.kivra_gym_module_enabled(
        g.id,
        'payments'::text,
        'admin'::text
      ) = true
    FOR UPDATE OF g, u
  ),
  saved_config AS (
    INSERT INTO public.tenant_payment_configs (
      tenant_id,
      provider,
      access_token,
      refresh_token,
      public_key,
      mp_user_id,
      token_expires_at,
      live_mode,
      refresh_lock_id,
      refresh_lock_until,
      disconnected_at,
      updated_at
    )
    SELECT
      ${String(gymId)},
      'mercadopago',
      ${encryptedAccessToken},
      ${encryptedRefreshToken},
      ${publicKey},
      ${String(data.user_id)},
      ${tokenExpiresAt}::timestamptz,
      ${resolvedLiveMode}::boolean,
      NULL,
      NULL,
      NULL,
      NOW()
    FROM authorized_gym

    ON CONFLICT (tenant_id)
    DO UPDATE SET
      access_token = EXCLUDED.access_token,
      refresh_token = EXCLUDED.refresh_token,
      public_key = EXCLUDED.public_key,
      mp_user_id = EXCLUDED.mp_user_id,
      token_expires_at = EXCLUDED.token_expires_at,
      live_mode = EXCLUDED.live_mode,
      refresh_lock_id = NULL,
      refresh_lock_until = NULL,
      disconnected_at = NULL,
      updated_at = NOW()

    WHERE tenant_payment_configs.provider = 'mercadopago'
  AND tenant_payment_configs.mp_user_id = EXCLUDED.mp_user_id
  AND (
    tenant_payment_configs.live_mode IS NULL
    OR tenant_payment_configs.live_mode = EXCLUDED.live_mode
  )

    RETURNING id, tenant_id, mp_user_id
  ),
  advanced_generation AS (
    UPDATE public.gyms AS g
    SET mp_oauth_generation = g.mp_oauth_generation + 1
    FROM saved_config AS c
    WHERE g.id = c.tenant_id::integer
    RETURNING g.id, g.mp_oauth_generation
  ),
  audit_entry AS (
    INSERT INTO public.saas_audit_log (
      actor_user_id,
      action,
      entity_type,
      entity_id,
      gym_id,
      details
    )
    SELECT
      ${stateData.userId},
      'mercadopago_connected',
      'tenant_payment_config',
      c.id::text,
      g.id,
      jsonb_build_object(
        'provider', 'mercadopago',
        'mp_user_id', c.mp_user_id,
        'oauth_generation', g.mp_oauth_generation
      )
    FROM saved_config AS c
    INNER JOIN advanced_generation AS g
      ON g.id = c.tenant_id::integer
    RETURNING id
  )
  SELECT c.tenant_id
  FROM saved_config AS c
  INNER JOIN advanced_generation AS g
    ON g.id = c.tenant_id::integer
  CROSS JOIN audit_entry
`;


    if (rows.length !== 1) {
      return fail(403, "authorization_revoked");
    }

    console.log(
      "[MP OAUTH CALLBACK] Vinculación completada. Gym:",
      gymId
    );

    return res.status(200).json({ success: true });

  } catch (err) {
    if (err instanceof MercadoPagoOAuthStateError) {
      console.warn(
        "[MP OAUTH CALLBACK]",
        err.code
      );

      return fail(403, "invalid_state");
    }

    console.error(
      "[MP OAUTH CALLBACK]",
      err instanceof Error
        ? err.name
        : "UnknownError"
    );

    return fail(500, "oauth_failed");
  }
};


export const getMemberPaymentAvailability = async (
  req: AuthenticatedRequest,
  res: Response
) => {
  res.setHeader("Cache-Control", "no-store");

  const unavailable = () =>
    res.status(200).json({
      success: true,
      available: false,
    });

  try {
    const auth = req.auth;

    if (!auth) {
      return res.status(401).json({
        success: false,
        available: false,
      });
    }

    if (
      auth.role !== "member" ||
      auth.gymStatus !== "active" ||
      auth.gymId === null ||
      !Number.isSafeInteger(auth.gymId) ||
      auth.gymId <= 0
    ) {
      return res.status(403).json({
        success: false,
        available: false,
      });
    }

    const gymId = auth.gymId;

    const [member] = await sql`
      SELECT m.id
      FROM public.members m
      INNER JOIN public.gyms g ON g.id = m.gym_id
      WHERE m.user_id = ${auth.userId}
        AND m.gym_id = ${gymId}
        AND m.status = 'active'
        AND g.status = 'active'
      LIMIT 1
    `;

    if (!member) {
      return unavailable();
    }

    const checkoutApi = getMercadoPagoCheckoutApi();

    const useTestCredentials =
      useTestCredentialsForTenant(String(gymId));

    const rows = await sql`
      SELECT
        mp_user_id,
        disconnected_at,
        live_mode,
        NULLIF(BTRIM(access_token), '') IS NOT NULL
          AS has_access_token,
        NULLIF(BTRIM(refresh_token), '') IS NOT NULL
          AS has_refresh_token
      FROM public.tenant_payment_configs
      WHERE tenant_id = ${String(gymId)}
        AND provider = 'mercadopago'
      LIMIT 2
    `;

    if (rows.length > 1) {
      return unavailable();
    }

    const config = rows[0];

    if (config?.disconnected_at != null) {
      return unavailable();
    }

    if (checkoutApi === "orders") {
      if (
        useTestCredentials ||
        !config ||
        config.live_mode !== true ||
        !/^\d+$/.test(
          process.env.MP_CLIENT_ID?.trim() ?? ""
        )
      ) {
        return unavailable();
      }

      try {
        const url = new URL(
          process.env.FRONTEND_URL?.trim() ?? ""
        );

        if (
          url.protocol !== "https:" ||
          url.username ||
          url.password
        ) {
          return unavailable();
        }
      } catch {
        return unavailable();
      }
    } else {
      if (
        !process.env.FRONTEND_URL?.trim() ||
        !process.env.PUBLIC_URL?.trim()
      ) {
        return unavailable();
      }
    }

    if (useTestCredentials) {
      return res.status(200).json({
        success: true,
        available:
          checkoutApi === "preferences" &&
          Boolean(getTestAccessToken()) &&
          /^\d+$/.test(getTestSellerUserId() ?? ""),
      });
    }

    if (
      !config ||
      !/^\d+$/.test(String(config.mp_user_id ?? "")) ||
      config.live_mode !== getExpectedLiveMode() ||
      config.has_access_token !== true ||
      config.has_refresh_token !== true
    ) {
      return unavailable();
    }

    return res.status(200).json({
      success: true,
      available: true,
    });

  } catch (error) {
    console.error("[MP MEMBER PAYMENT AVAILABILITY]", {
      errorName:
        error instanceof Error
          ? error.name
          : "UnknownError",
    });

    return res.status(503).json({
      success: false,
      available: false,
    });
  }
};

// 3. Crear Preferencia de Pago dinámicamente
export const createPreference = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { memberId, planId } = req.body;

    if (!req.auth) {
      return res.status(401).json({ error: "Autenticación requerida." });
    }

    if (!memberId) {
      return res.status(400).json({ error: "El memberId es obligatorio." });
    }

    const requestedMemberId = Number(memberId);

    const memberResult =
      req.auth.role === "superadmin"
        ? await sql`
            SELECT
              m.id AS member_id,
              m.first_name,
              m.last_name,
              m.gym_id,
              m.user_id,
              COALESCE(m.email, u.email) AS email
            FROM members m
            LEFT JOIN users u ON u.id = m.user_id
            WHERE m.id = ${requestedMemberId}
               OR m.user_id = ${requestedMemberId}
            LIMIT 1
          `
        : req.auth.role === "member"
        ? await sql`
            SELECT
              m.id AS member_id,
              m.first_name,
              m.last_name,
              m.gym_id,
              m.user_id,
              COALESCE(m.email, u.email) AS email
            FROM members m
            LEFT JOIN users u ON u.id = m.user_id
            WHERE m.user_id = ${req.auth.userId}
              AND m.gym_id = ${req.auth.gymId}
            LIMIT 1
          `
        : await sql`
            SELECT
              m.id AS member_id,
              m.first_name,
              m.last_name,
              m.gym_id,
              m.user_id,
              COALESCE(m.email, u.email) AS email
            FROM members m
            LEFT JOIN users u ON u.id = m.user_id
            WHERE (m.id = ${requestedMemberId} OR m.user_id = ${requestedMemberId})
              AND m.gym_id = ${req.auth.gymId}
            LIMIT 1
          `;

    const memberRows = Array.isArray(memberResult)
      ? memberResult
      : (memberResult as any).rows || [];
    const member = memberRows[0];

    if (!member) {
      return res.status(404).json({
        error: "No se encontró el socio especificado.",
      });
    }

    if (!member.email) {
      return res.status(400).json({
        error: "El socio no tiene un correo electrónico registrado.",
      });
    }
    // Verificar que el gimnasio no haya desconectado
// Mercado Pago antes de preparar una membresia.
const [paymentConfig] = await sql`
  SELECT
    mp_user_id,
    disconnected_at
  FROM public.tenant_payment_configs
  WHERE tenant_id = ${String(member.gym_id)}
    AND provider = 'mercadopago'
  LIMIT 1
`;

if (
  paymentConfig &&
  paymentConfig.disconnected_at != null
) {
  return res.status(409).json({
    code: "MP_ACCOUNT_DISCONNECTED",
    error: "El gimnasio tiene Mercado Pago desconectado.",
  });
}
    let plan = null;

    if (planId) {
      const planResult = await sql`
        SELECT id, name, price
        FROM membership_plans
        WHERE id = ${Number(planId)}
          AND gym_id = ${Number(member.gym_id)}
          AND is_active = true
        LIMIT 1
      `;

      const planRows = Array.isArray(planResult)
        ? planResult
        : (planResult as any).rows || [];
      plan = planRows[0];
    }

    if (!plan && !planId) {
      // Only offer the current unpaid period as a fallback. A historical
      // subscription is not proof that a plan is still available for checkout.
      const activePlanResult = await sql`
        SELECT p.id, p.name, p.price
        FROM subscriptions s
        JOIN membership_plans p ON p.id = s.plan_id
        WHERE s.member_id = ${member.member_id}
          AND p.gym_id = ${Number(member.gym_id)}
          AND s.payment_status = 'pending'
          AND s.status IN ('active', 'scheduled')
          AND s.end_date > public.kivra_today()
        ORDER BY s.start_date ASC
        LIMIT 1
      `;

      const activePlanRows = Array.isArray(activePlanResult)
        ? activePlanResult
        : (activePlanResult as any).rows || [];
      plan = activePlanRows[0];
    }

    if (!plan) {
      return res.status(404).json({
        error: "No se encontró un plan válido para este socio.",
      });
    }

    // The DB function serializes checkout preparation for this member.
    const [preparedCheckout] = await sql`
      SELECT public.prepare_gym_membership_checkout(
        ${Number(member.gym_id)}, ${Number(member.member_id)}, ${Number(plan.id)}
      ) AS subscription_id
    `;
    const checkoutSubscriptionId = Number(preparedCheckout?.subscription_id);
    if (!Number.isSafeInteger(checkoutSubscriptionId) || checkoutSubscriptionId <= 0) {
      return res.status(500).json({ error: "No se pudo preparar la membresía pendiente." });
    }

    const unitPrice = Number(plan.price);
    if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
      return res.status(500).json({
        error: "El plan tiene un precio inválido.",
      });
    }


const tenantId = Number(member.gym_id);
const tenantIdParam = String(tenantId);

const useTestCredentials =
  useTestCredentialsForTenant(tenantIdParam);

const checkoutApi = getMercadoPagoCheckoutApi();
const preferenceContext = checkoutApi === "preferences"
  ? await getMercadoPagoPreferenceContext(tenantId)
  : null;

if (checkoutApi === "preferences") {
  if (!preferenceContext) {
    return res.status(409).json({ code: "MP_INVALID_CHECKOUT_CONTEXT", error: "No se pudo validar el gimnasio." });
  }
  if (preferenceContext.disconnected) {
    return res.status(409).json({ code: "MP_ACCOUNT_DISCONNECTED", error: "El gimnasio tiene Mercado Pago desconectado." });
  }
  if (!useTestCredentials && (!preferenceContext.sellerId || !/^\d+$/.test(preferenceContext.sellerId))) {
    return res.status(409).json({ code: "ACCOUNT_NOT_CONNECTED", error: "El gimnasio debe vincular su cuenta de Mercado Pago." });
  }
}

let tenantAccessToken: string;

if (useTestCredentials) {
  const testAccessToken = getTestAccessToken();

  if (!testAccessToken) {
    return res.status(500).json({
      code: "MP_TEST_CONFIGURATION_ERROR",
      error: "Las credenciales de prueba de Mercado Pago no están configuradas.",
    });
  }

  tenantAccessToken = testAccessToken;
} else {
  try {
    tenantAccessToken =
      await getMercadoPagoAccessToken(tenantId);

  } catch (error) {
    if (error instanceof MercadoPagoTokenError) {
      if (
        error.code === "ACCOUNT_NOT_CONNECTED" ||
        error.code === "RECONNECT_REQUIRED"
      ) {
        return res.status(409).json({
          code: error.code,
          error: "El gimnasio debe vincular nuevamente su cuenta de Mercado Pago.",
        });
      }

      if (error.code === "REFRESH_IN_PROGRESS") {
        res.setHeader("Retry-After", "5");

        return res.status(503).json({
          code: error.code,
          error: "Las credenciales se están renovando. Reintente en unos segundos.",
        });
      }

      console.error(
        "[MP PREFERENCE TOKEN]",
        error.code
      );

      return res.status(503).json({
        code: "MP_TOKEN_UNAVAILABLE",
        error: "No se pudieron obtener las credenciales de Mercado Pago.",
      });
    }

    console.error(
      "[MP PREFERENCE TOKEN]",
      error instanceof Error
        ? error.name
        : "UnknownError"
    );

    return res.status(500).json({
      code: "MP_TOKEN_ERROR",
      error: "No se pudieron procesar las credenciales de Mercado Pago.",
    });
  }
}
    if (checkoutApi === "orders") {
  if (useTestCredentials) {
    return res.status(409).json({
      code: "MP_ORDERS_REQUIRES_OAUTH",
      error: "Orders requiere una cuenta vinculada mediante OAuth.",
    });
  }

  try {
    const order = await createMercadoPagoOrder({
      gymId: tenantId,
      memberId: Number(member.member_id),
      planId: Number(plan.id),
      subscriptionId: checkoutSubscriptionId,
      accessToken: tenantAccessToken,
    });

    return res.status(200).json(order);

  } catch (error) {
    if (error instanceof MercadoPagoOrderError) {
      console.warn("[MP ORDER CHECKOUT]", {
        code: error.code,
        gymId: tenantId,
      });

      const conflictCodes = [
        "ORDER_CREATION_PENDING",
        "ORDER_NOT_AVAILABLE",
        "ORDER_REQUIRES_REVIEW",
        "ORDER_CONTEXT_MISMATCH",
        "INVALID_CHECKOUT_CONTEXT",
      ];

      return res.status(
        conflictCodes.includes(error.code) ? 409 : 503
      ).json({
        code: error.code,
        error: error.message,
      });
    }

    console.error("[MP ORDER CHECKOUT]", {
      errorName:
        error instanceof Error
          ? error.name
          : "UnknownError",
    });

    return res.status(503).json({
      code: "MP_ORDER_UNAVAILABLE",
      error: "No se pudo generar el checkout de Mercado Pago.",
    });
  }
}
    const frontendUrl = process.env.FRONTEND_URL?.replace(/\/$/, "");
    const publicUrl = process.env.PUBLIC_URL?.replace(/\/$/, "");

    if (!frontendUrl || !publicUrl) {
      return res.status(500).json({
        error: "FRONTEND_URL y PUBLIC_URL deben estar definidas.",
      });
    }

    const returnTarget =
      req.auth.role === "admin" || req.auth.role === "superadmin"
        ? "admin"
        : "member";
    const successUrl = `${publicUrl}/api/payments/return?status=success&target=${returnTarget}`;
    const failureUrl = `${publicUrl}/api/payments/return?status=failure&target=${returnTarget}`;
    const pendingUrl = `${publicUrl}/api/payments/return?status=pending&target=${returnTarget}`;
    const webhookUrl = `${publicUrl}/api/payments/webhook?source_news=webhooks`;

    if (!preferenceContext) {
      return res.status(409).json({ code: "MP_INVALID_CHECKOUT_CONTEXT", error: "No se pudo validar el contexto de Mercado Pago." });
    }

    const operationId = randomUUID();
    const externalReference = JSON.stringify({
      tenantId: tenantIdParam,
      memberId: member.member_id,
      planId: plan.id,
      quotedAmount: unitPrice,
      subscriptionId: checkoutSubscriptionId,
      operationId,
    });
    const preferenceBody = JSON.stringify({
      items: [{ id: String(plan.id), title: plan.name, quantity: 1, unit_price: unitPrice, currency_id: "ARS" }],
      external_reference: externalReference,
      back_urls: { success: successUrl, failure: failureUrl, pending: pendingUrl },
      notification_url: webhookUrl,
      auto_return: "approved",
    });
    const preferenceHeaders = {
      Authorization: `Bearer ${tenantAccessToken}`,
      "Content-Type": "application/json",
      ...(process.env.MP_INTEGRATOR_ID?.trim()
        ? { "X-Integrator-Id": process.env.MP_INTEGRATOR_ID.trim() }
        : {}),
    };

    const reservation = await reserveMercadoPagoPreferenceOperation({
      operationId,
      gymId: tenantId,
      memberId: Number(member.member_id),
      planId: Number(plan.id),
      subscriptionId: checkoutSubscriptionId,
      expectedGeneration: preferenceContext.generation,
      expectedSellerId: preferenceContext.sellerId,
      useTestCredentials,
      externalReference,
    });
    if (reservation !== "RESERVED") {
      console.warn("[MP PREFERENCE RESERVATION]", { gymId: tenantId, operationId, code: reservation });
      switch (reservation) {
        case "ACCOUNT_DISCONNECTED":
          return res.status(409).json({ code: "MP_ACCOUNT_DISCONNECTED", error: "El gimnasio tiene Mercado Pago desconectado." });
        case "ACCOUNT_NOT_CONNECTED":
          return res.status(409).json({ code: "ACCOUNT_NOT_CONNECTED", error: "El gimnasio debe vincular su cuenta de Mercado Pago." });
        case "AUTHORIZATION_CHANGED":
        case "ACCOUNT_CHANGED":
          return res.status(409).json({ code: "MP_AUTHORIZATION_CHANGED", error: "La autorización de Mercado Pago cambió. Inicie nuevamente el checkout." });
        case "PREFERENCE_PENDING":
          return res.status(409).json({ code: "MP_PREFERENCE_PENDING", error: "Existe una operación de pago pendiente de confirmación." });
        case "INVALID_GYM":
        case "INVALID_CHECKOUT_CONTEXT":
          return res.status(409).json({ code: "MP_INVALID_CHECKOUT_CONTEXT", error: "La membresía ya no está disponible para el pago." });
        default:
          return res.status(500).json({ code: "MP_PREFERENCE_RESERVATION_ERROR", error: "No se pudo preparar la operación de pago." });
      }
    }

    let knownPreferenceId: string | null = null;
    let preference: any;
    try {
      const mpResponse = await fetch("https://api.mercadopago.com/checkout/preferences", {
        method: "POST",
        headers: preferenceHeaders,
        body: preferenceBody,
        redirect: "error",
        signal: AbortSignal.timeout(15000),
      });
if (!mpResponse.ok) {
  const providerStatus = mpResponse.status;

  console.warn("[MP PREFERENCE PROVIDER ERROR]", {
    gymId: tenantId,
    operationId,
    httpStatus: providerStatus,
  });

  // Confirmed provider rejections.
  const definitiveRejection =
    providerStatus === 400 ||
    providerStatus === 401 ||
    providerStatus === 403 ||
    providerStatus === 422;

  if (definitiveRejection) {
    await completeMercadoPagoPreferenceOperation({
      operationId,
      gymId: tenantId,
      status: "failed",
      preferenceId: null,
    });

    console.warn("[MP PREFERENCE REJECTED]", {
      gymId: tenantId,
      operationId,
      httpStatus: providerStatus,
    });
    return res.status(502).json({
      code: "MP_PREFERENCE_REJECTED",
      error: "Mercado Pago rechazo la solicitud de pago. Intente nuevamente o contacte al gimnasio.",
    });
  }
  // Preserve uncertain operations for reconciliation.
  throw new Error("Mercado Pago preference request failed");
}

      preference = await mpResponse.json();
      if (typeof preference?.id === "string" && preference.id.trim()) {
        knownPreferenceId = preference.id;
      }
      if (!knownPreferenceId || typeof preference?.init_point !== "string" || !preference.init_point.trim()) {
        throw new Error("Invalid Mercado Pago preference response");
      }
      const checkoutUrl = new URL(preference.init_point);
      if (checkoutUrl.protocol !== "https:" || checkoutUrl.username || checkoutUrl.password) {
        throw new Error("Invalid Mercado Pago checkout URL");
      }
      await completeMercadoPagoPreferenceOperation({
        operationId, gymId: tenantId, status: "created", preferenceId: knownPreferenceId,
      });
    } catch (error) {
      console.error("[MP PREFERENCE UNCERTAIN]", { gymId: tenantId, operationId, errorName: error instanceof Error ? error.name : "UnknownError" });
      try {
        await completeMercadoPagoPreferenceOperation({
          operationId, gymId: tenantId, status: "requires_review", preferenceId: knownPreferenceId,
        });
      } catch (persistenceError) {
        console.error("[MP PREFERENCE PERSISTENCE ERROR]", { gymId: tenantId, operationId, errorName: persistenceError instanceof Error ? persistenceError.name : "UnknownError" });
      }
      return res.status(503).json({ code: "MP_PREFERENCE_REQUIRES_REVIEW", error: "No se pudo confirmar la operación de Mercado Pago. Se requiere verificar su estado." });
    }
    return res.status(200).json({
      id: knownPreferenceId,
      init_point: preference.init_point,
      sandbox_init_point: preference.sandbox_init_point,
      checkout_url: preference.init_point,
      checkout_mode: useTestCredentials ? "test-credentials" : "production",
    });
  } catch (error: any) {
    console.error("[MP PREFERENCE EXCEPTION]:", error instanceof Error ? error.name : "UnknownError");
    return res.status(500).json({
      error: "No se pudo procesar el checkout de Mercado Pago.",
    });
  }
};

export const handlePaymentReturn = async (req: Request, res: Response) => {
  const frontendUrl = process.env.FRONTEND_URL?.replace(/\/$/, "");

  if (!frontendUrl) {
    return res.status(500).json({
      error: "FRONTEND_URL no está configurada en el entorno.",
    });
  }

  const rawStatus = Array.isArray(req.query.status)
    ? String(req.query.status[req.query.status.length - 1] || "")
    : String(req.query.status || "");
  const rawCollectionStatus = Array.isArray(req.query.collection_status)
    ? String(
        req.query.collection_status[
          req.query.collection_status.length - 1
        ] || ""
      )
    : String(req.query.collection_status || "");

  const status = (rawCollectionStatus || rawStatus).toLowerCase();
  const target = String(req.query.target || "member").toLowerCase();

  const normalizedStatus =
    status === "approved" || status === "success"
      ? "success"
      : status === "pending" || status === "in_process"
      ? "pending"
      : status === "rejected" ||
        status === "cancelled" ||
        status === "failure"
      ? "failure"
      : "unknown";

  const destination =
    target === "admin"
      ? `${frontendUrl}/admin/pagos?payment=${encodeURIComponent(normalizedStatus)}`
      : `${frontendUrl}/miembro/membresia?payment=${encodeURIComponent(normalizedStatus)}`;

  return res.redirect(destination);
};

// 4. Webhook para recibir notificaciones de pago
export const handleWebhook = async (req: Request, res: Response) => {
  try {
    const signatureCheck = verifyWebhookSignature(req);

    if (!signatureCheck.valid) {
  console.warn("[MP WEBHOOK] Firma inválida. Solicitud rechazada.", {
  reason: signatureCheck.reason,
  hasSignature: Boolean(req.header("x-signature")),
  hasRequestId: Boolean(req.header("x-request-id")),
  hasQueryDataId: Boolean(req.query["data.id"]),
  hasBodyDataId: Boolean(req.body?.data?.id),

  // Diagnostico seguro de la estructura recibida.
  method: req.method,
  path: req.path,
  queryKeys: Object.keys(req.query || {}),
  bodyKeys: Object.keys(req.body || {}),
  hasLegacyQueryId: Boolean(req.query.id),
  hasLegacyTopic: Boolean(req.query.topic),
  hasLegacyResource: Boolean(req.body?.resource),
  hasLegacyBodyTopic: Boolean(req.body?.topic),
  contentType: req.header("content-type") || "missing",
});

  return res.status(401).json({
    error: "Firma de webhook inválida.",
  });
}

    const { type, data, action, user_id: bodyUserId } = req.body || {};

// ======================================================
// Procesar notificaciones de Mercado Pago Orders
// ======================================================

if (
  type === "order" ||
  req.query.type === "order" ||
  String(action || "").startsWith("order.")
) {
  const signedOrderId = req.query["data.id"];
  const mpOrderId = data?.id;

  // Verificar que el identificador del cuerpo coincida
  // exactamente con el identificador firmado.

  if (
    typeof mpOrderId !== "string" ||
    typeof signedOrderId !== "string" ||
    !/^ORD[A-Z0-9]{1,97}$/.test(mpOrderId) ||
    signedOrderId !== mpOrderId
  ) {
    console.warn("[MP ORDER WEBHOOK]", {
      reason: "INVALID_ORDER_ID",
    });

    return res.status(400).json({
      error: "Identificador de orden inválido.",
    });
  }

  // Require an explicitly configured OAuth environment and matching order mode.
  // Require an explicitly configured OAuth environment
// and compatible OAuth credentials for Orders.
const oauthTestMode = process.env.MP_OAUTH_TEST_MODE;

if (
  (oauthTestMode !== "true" && oauthTestMode !== "false") ||
  getExpectedLiveMode() !== true
) {
  console.warn("[MP ORDER WEBHOOK]", {
    reason: "ENVIRONMENT_NOT_ALLOWED",
  });

  return res.status(503).send("ERROR");
}

  try {
    console.info("[MP ORDER WEBHOOK RECEIVED]", {
      mpOrderId,
      action: String(action || ""),
    });

    const result = await processMercadoPagoOrder(
      mpOrderId
    );

    console.info("[MP ORDER WEBHOOK RESULT]", {
      mpOrderId,
      status: result.status,
      paymentId: result.paymentId,
    });

    return res.status(200).send("OK");

  } catch (error) {
    console.error("[MP ORDER WEBHOOK ERROR]", {
      mpOrderId,
      code:
        error instanceof MercadoPagoOrderError
          ? error.code
          : "ORDER_PROCESSING_FAILED",
      errorName:
        error instanceof Error
          ? error.name
          : "UnknownError",
    });

    // Permitir que Mercado Pago reintente la notificación.
    return res.status(503).send("ERROR");
  }
}
    if (
      !((type === "payment" || String(action || "").startsWith("payment.")) &&
        data?.id)
    ) {
      return res.status(200).send("OK");
    }

    // Validar que el ID recibido coincida con el ID firmado.
    const paymentId = String(data.id).trim();
    const signedPaymentId = req.query["data.id"];

    if (
      !/^\d{1,30}$/.test(paymentId) ||
      typeof signedPaymentId !== "string" ||
      signedPaymentId !== paymentId
    ) {
      console.warn("[MP WEBHOOK] Identificador de pago inconsistente.");

      return res.status(400).json({
        error: "Identificador de pago inválido.",
      });
    }

    const notificationUserId = String(
      bodyUserId || req.query.user_id || ""
    ).trim();

    if (!notificationUserId) {
      console.warn(
        `[MP WEBHOOK] Pago ${paymentId} sin user_id.`
      );

      return res.status(200).send("OK");
    }

    const testTenantId = String(
      process.env.MP_TEST_TENANT_ID || ""
    ).trim();

    const testSellerUserId = getTestSellerUserId();
    const useTestWebhookCredentials =
  useTestCredentialsForTenant(testTenantId) &&
  !!testSellerUserId &&
  notificationUserId === testSellerUserId;


let config: {
  tenant_id: string;
  access_token: string;
  mp_user_id: string;
} | null = null;

if (useTestWebhookCredentials) {
  const testAccessToken = getTestAccessToken();

  if (!testAccessToken) {
    console.error(
      "[MP WEBHOOK] Credenciales de prueba no configuradas."
    );

    return res.status(500).send("ERROR");
  }

  config = {
    tenant_id: testTenantId,
    access_token: testAccessToken,
    mp_user_id: testSellerUserId,
  };

} else {
  const configResult = await sql`
    SELECT tenant_id, mp_user_id
    FROM public.tenant_payment_configs
    WHERE provider = 'mercadopago'
      AND mp_user_id = ${notificationUserId}
    LIMIT 2
  `;

  if (configResult.length === 0) {
    console.warn(
      "[MP WEBHOOK] No existe configuración para el vendedor."
    );

    return res.status(200).send("OK");
  }

  if (configResult.length !== 1) {
    console.error(
      "[MP WEBHOOK] Configuración de vendedor ambigua."
    );

    return res.status(500).send("ERROR");
  }

  const row = configResult[0];

  const gymId = Number(row.tenant_id);
  const sellerUserId = String(row.mp_user_id ?? "");

  if (
    !Number.isSafeInteger(gymId) ||
    gymId <= 0 ||
    sellerUserId !== notificationUserId
  ) {
    console.error(
      "[MP WEBHOOK] Configuración de vendedor inválida."
    );

    return res.status(500).send("ERROR");
  }

  try {
    const accessToken =
      await getMercadoPagoAccessToken(gymId);

    config = {
      tenant_id: String(gymId),
      access_token: accessToken,
      mp_user_id: sellerUserId,
    };

  } catch (error) {
    if (error instanceof MercadoPagoTokenError) {
      console.error(
        "[MP WEBHOOK TOKEN]",
        error.code
      );

      return res.status(503).send("ERROR");
    }

    console.error(
      "[MP WEBHOOK TOKEN]",
      error instanceof Error
        ? error.name
        : "UnknownError"
    );

    return res.status(500).send("ERROR");
  }
}

if (!config?.access_token) {
  console.error(
    "[MP WEBHOOK] Credenciales no disponibles."
  );

  return res.status(500).send("ERROR");
}



    // Consultar el pago directamente con Mercado Pago.
    const mpRes = await fetch(
      `https://api.mercadopago.com/v1/payments/${encodeURIComponent(paymentId)}`,
      {
        headers: {
          Authorization: `Bearer ${config.access_token}`,
        },
        signal: AbortSignal.timeout(15000),
      }
    );

    if (!mpRes.ok) {
      console.error(
        `[MP WEBHOOK] Error consultando pago ${paymentId}. HTTP ${mpRes.status}`
      );

      // Permitir reintentos ante errores transitorios.
      if (mpRes.status === 429 || mpRes.status >= 500) {
        return res.status(502).send("ERROR");
      }

      return res.status(200).send("OK");
    }

    const paymentData = await mpRes.json();

    // Verificar que Mercado Pago devolvió el pago solicitado.
    if (String(paymentData.id) !== paymentId) {
      console.warn("[MP WEBHOOK] ID de pago inconsistente.");

      return res.status(200).send("OK");
    }

    const paymentSellerUserId = String(
      paymentData.collector_id ?? paymentData.user_id ?? ""
    );

    if (paymentSellerUserId !== String(config.mp_user_id)) {
      console.warn(
        `[MP WEBHOOK] El pago ${paymentId} no pertenece a la cuenta configurada.`
      );

      return res.status(200).send("OK");
    }

    // Procesar únicamente pagos aprobados.
    if (paymentData.status !== "approved") {
      return res.status(200).send("OK");
    }

    // Validar moneda.
    if (paymentData.currency_id !== "ARS") {
      console.warn(
        `[MP WEBHOOK] Moneda inesperada para pago ${paymentId}.`
      );

      return res.status(200).send("OK");
    }

    let externalRef: {
      tenantId?: string;
      memberId?: string | number;
      planId?: string | number;
      quotedAmount?: number;
      subscriptionId?: number | null;
    } = {};

    try {
      const parsed = JSON.parse(
        paymentData.external_reference || "{}"
      );

      if (
        !parsed ||
        typeof parsed !== "object" ||
        Array.isArray(parsed)
      ) {
        return res.status(200).send("OK");
      }

      externalRef = parsed;
    } catch {
      console.warn(
        `[MP WEBHOOK] external_reference inválido para pago ${paymentId}.`
      );

      return res.status(200).send("OK");
    }

    const tenantId = Number(externalRef.tenantId);
    const memberId = Number(externalRef.memberId);
    const planId = Number(externalRef.planId);

    // Validar identificadores y aislamiento entre gimnasios.
    if (
      !Number.isSafeInteger(tenantId) ||
      tenantId <= 0 ||
      !Number.isSafeInteger(memberId) ||
      memberId <= 0 ||
      !Number.isSafeInteger(planId) ||
      planId <= 0 ||
      String(tenantId) !== String(config.tenant_id)
    ) {
      console.warn(
        `[MP WEBHOOK] Referencia inconsistente para pago ${paymentId}.`
      );

      return res.status(200).send("OK");
    }

    // Verificar que el miembro pertenece al gimnasio.
    const [member] = await sql`
      SELECT id, gym_id
      FROM public.members
      WHERE id = ${memberId}
        AND gym_id = ${tenantId}
      LIMIT 1
    `;

    if (!member) {
      console.warn(
        `[MP WEBHOOK] Miembro ${memberId} no pertenece al gimnasio ${tenantId}.`
      );

      return res.status(200).send("OK");
    }

    // Verificar que el plan pertenece al gimnasio.
    const [plan] = await sql`
      SELECT id, price, duration_months
      FROM public.membership_plans
      WHERE id = ${planId}
        AND gym_id = ${tenantId}
      LIMIT 1
    `;

    if (!plan) {
      console.warn(
        `[MP WEBHOOK] Plan ${planId} no pertenece al gimnasio ${tenantId}.`
      );

      return res.status(200).send("OK");
    }

    // Conservar el precio establecido al generar el checkout.
    // Los pagos antiguos sin importe requieren revisión manual.
    if (
      externalRef.quotedAmount === undefined ||
      externalRef.quotedAmount === null
    ) {
      console.error(
        `[MP WEBHOOK] LEGACY_PAYMENT_REQUIRES_REVIEW payment=${paymentId}. Missing checkout quote.`
      );

      return res.status(200).send("OK");
    }

    if (externalRef.subscriptionId === undefined) {
      console.error(
        `[MP WEBHOOK] LEGACY_PAYMENT_REQUIRES_REVIEW payment=${paymentId}. Missing subscription binding.`
      );

      return res.status(200).send("OK");
    }

    const subscriptionId =
      externalRef.subscriptionId === null
        ? null
        : Number(externalRef.subscriptionId);

    if (
      subscriptionId !== null &&
      (!Number.isSafeInteger(subscriptionId) || subscriptionId <= 0)
    ) {
      return res.status(200).send("OK");
    }

    const expectedAmount = Number(externalRef.quotedAmount);
    const paidAmount = Number(paymentData.transaction_amount);

    // Validar el importe abonado.
    if (
      !Number.isFinite(expectedAmount) ||
      expectedAmount <= 0 ||
      !Number.isFinite(paidAmount) ||
      paidAmount <= 0 ||
      Math.abs(expectedAmount - paidAmount) > 0.01
    ) {
      console.warn(
        `[MP WEBHOOK] Importe inválido para pago ${paymentId}. Esperado=${expectedAmount} recibido=${paidAmount}`
      );

      return res.status(200).send("OK");
    }

    // Acreditación atómica mediante PostgreSQL.
    await sql`
      SELECT public.record_gym_membership_payment_v2(
        ${tenantId},
        ${memberId},
        ${planId},
        'mercadopago',
        ${paymentId},
        'Mercado Pago webhook',
        ${paidAmount},
        ${subscriptionId}
      ) AS payment_id
    `;

    console.log(
      `[MP WEBHOOK] Pago ${paymentId} procesado para el miembro ${memberId} del gimnasio ${tenantId}.`
    );

    return res.status(200).send("OK");

  } catch (error) {
    console.error(
      "[MP WEBHOOK EXCEPTION]:",
      error instanceof Error ? error.name : "UnknownError"
    );

    return res.status(500).send("ERROR");
  }
};