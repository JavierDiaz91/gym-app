/**
 * Determina el ambiente de una credencial devuelta
 * por la API OAuth de Mercado Pago.
 *
 * true  = produccion
 * false = sandbox
 * null  = ambiente no verificable o inconsistente
 */
export function resolveMercadoPagoTokenMode(
  accessToken: unknown,
  liveMode: unknown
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

  // Rechazar valores explicitos invalidos.
  if (
    liveMode !== undefined &&
    typeof liveMode !== "boolean"
  ) {
    return null;
  }

  // Token exclusivo del ambiente sandbox.
  if (isTestToken) {
    if (liveMode === true) {
      return null;
    }

    return false;
  }

  // APP_USR requiere confirmacion explicita
  // del ambiente mediante live_mode.
  if (isAppUserToken) {
    if (typeof liveMode === "boolean") {
      return liveMode;
    }
  }

  // No asumir el ambiente de credenciales desconocidas.
  return null;
}