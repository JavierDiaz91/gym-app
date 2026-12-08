/**
 * Verifica la identidad de un vendedor de prueba
 * mediante la API oficial de Mercado Pago.
 */
export async function verifyMercadoPagoTestSeller(
  accessToken: string,
  expectedSellerId: string
): Promise<void> {
  const allowedSellerId = String(
    process.env.MP_OAUTH_ALLOWED_TEST_SELLER_ID || ""
  ).trim();

  // Exclusivo del entorno de pruebas.
  if (process.env.MP_OAUTH_TEST_MODE !== "true") {
    throw new Error("MP_TEST_ENVIRONMENT_REQUIRED");
  }

  // Validar la configuracion local.
  if (!/^\d+$/.test(allowedSellerId)) {
    throw new Error("MP_TEST_SELLER_NOT_CONFIGURED");
  }

  // Validar el vendedor esperado.
  if (String(expectedSellerId) !== allowedSellerId) {
    throw new Error("MP_TEST_SELLER_NOT_ALLOWED");
  }

  if (
    typeof accessToken !== "string" ||
    !accessToken.trim()
  ) {
    throw new Error("MP_INVALID_ACCESS_TOKEN");
  }

  const response = await fetch(
    "https://api.mercadopago.com/users/me",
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
    throw new Error("MP_SELLER_VERIFICATION_FAILED");
  }

  const account = await response.json();

  // Confirmar la identidad real del titular del token.
  if (String(account?.id) !== allowedSellerId) {
    throw new Error("MP_SELLER_IDENTITY_MISMATCH");
  }

  // Confirmar que pertenece a Argentina.
  if (account?.site_id !== "MLA") {
    throw new Error("MP_SELLER_SITE_MISMATCH");
  }

  // Rechazar cuentas que no sean de prueba.
  if (
    !Array.isArray(account?.tags) ||
    !account.tags.includes("test_user")
  ) {
    throw new Error("MP_SELLER_IS_NOT_TEST_USER");
  }
}
export async function verifyMercadoPagoProductionSeller(
  accessToken: string,
  expectedSellerId: string
): Promise<void> {
  if (process.env.MP_OAUTH_TEST_MODE !== "false") {
    throw new Error("MP_PRODUCTION_ENVIRONMENT_REQUIRED");
  }

  if (!/^\d+$/.test(expectedSellerId)) {
    throw new Error("MP_INVALID_SELLER_ID");
  }

  if (
    typeof accessToken !== "string" ||
    !accessToken.startsWith("APP_USR-") ||
    accessToken.length <= "APP_USR-".length
  ) {
    throw new Error("MP_INVALID_ACCESS_TOKEN");
  }

  const response = await fetch(
    "https://api.mercadopago.com/users/me",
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
    throw new Error("MP_SELLER_VERIFICATION_FAILED");
  }

  const account = await response.json();

  if (String(account?.id) !== expectedSellerId) {
    throw new Error("MP_SELLER_IDENTITY_MISMATCH");
  }

  if (account?.site_id !== "MLA") {
    throw new Error("MP_SELLER_SITE_MISMATCH");
  }

  if (
    !Array.isArray(account?.tags) ||
    !account.tags.every(
      (tag: unknown) => typeof tag === "string"
    )
  ) {
    throw new Error("MP_INVALID_SELLER_RESPONSE");
  }

  if (account.tags.includes("test_user")) {
    throw new Error("MP_TEST_SELLER_NOT_ALLOWED");
  }
}