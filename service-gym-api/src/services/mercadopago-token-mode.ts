/**
 * Determina el modo de una credencial OAuth.
 *
 * true  = modo live
 * false = modo sandbox
 * null  = modo no verificable o inconsistente
 *
 * El modo del token no determina por si solo
 * si el titular es una cuenta real o de prueba.
 */
export function resolveMercadoPagoTokenMode(
  accessToken: unknown,
  liveMode: unknown,
  verifiedTestSeller = false
): boolean | null {
  if (
    typeof accessToken !== "string" ||
    !accessToken.trim()
  ) {
    return null;
  }

  const isTestToken =
    accessToken.startsWith("TEST-") &&
    accessToken.length > 5;

  const isAppUserToken =
    accessToken.startsWith("APP_USR-") &&
    accessToken.length > 8;

  if (
    liveMode !== undefined &&
    typeof liveMode !== "boolean"
  ) {
    return null;
  }

  if (isTestToken) {
    if (liveMode === true) {
      return null;
    }

    return false;
  }

  if (isAppUserToken) {
    if (typeof liveMode === "boolean") {
      return liveMode;
    }

    // Excepcion exclusiva para DEV y vendedores
    // de prueba previamente verificados mediante API.
    if (
      liveMode === undefined &&
      verifiedTestSeller === true &&
      process.env.MP_OAUTH_TEST_MODE === "true" &&
      process.env.MP_OAUTH_REQUEST_TEST_TOKEN === "false"
    ) {
      return true;
    }
  }

  return null;
}