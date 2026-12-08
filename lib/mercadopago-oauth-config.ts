
import "server-only";

const CALLBACK_PATH = "/api/mercadopago/callback";

export const MP_OAUTH_COOKIE_NAME =
  "__Host-kivra_mp_oauth";

export const MP_OAUTH_COOKIE_MAX_AGE = 600;

export function getMercadoPagoOAuthConfig() {
  const redirectUriValue =
    process.env.MP_OAUTH_REDIRECT_URI?.trim();

  const apiUrlValue =
    process.env.MP_OAUTH_API_URL?.trim();

  if (!redirectUriValue || !apiUrlValue) {
    throw new Error("Configuración OAuth incompleta.");
  }

  const redirectUri = new URL(redirectUriValue);
  const apiUrl = new URL(apiUrlValue);

  // El callback debe utilizar HTTPS y una ruta exacta.
  if (
    redirectUri.protocol !== "https:" ||
    redirectUri.pathname !== CALLBACK_PATH ||
    redirectUri.username ||
    redirectUri.password ||
    redirectUri.search ||
    redirectUri.hash
  ) {
    throw new Error("URL de callback OAuth inválida.");
  }

  // El backend debe utilizar una conexión HTTPS.
  if (
    apiUrl.protocol !== "https:" ||
    apiUrl.username ||
    apiUrl.password ||
    apiUrl.search ||
    apiUrl.hash ||
    !["/", "/api", "/api/"].includes(apiUrl.pathname)
  ) {
    throw new Error("URL del backend OAuth inválida.");
  }

  return {
    redirectUri: redirectUri.toString(),
    frontendOrigin: redirectUri.origin,
    apiOrigin: apiUrl.origin,
    connectUrl:
      `${apiUrl.origin}/api/mercadopago/connect`,
    callbackUrl:
      `${apiUrl.origin}/api/mercadopago/callback`,
  };
}

export function isValidMercadoPagoAuthorizationUrl(
  value: string,
  expectedRedirectUri: string
): boolean {
  try {
    const url = new URL(value);

    if (
      url.origin !== "https://auth.mercadopago.com" ||
      url.pathname !== "/authorization" ||
      url.username ||
      url.password ||
      url.hash
    ) {
      return false;
    }

    const params = url.searchParams;

    const requiredParams = [
      "client_id",
      "response_type",
      "platform_id",
      "redirect_uri",
      "state",
      "code_challenge",
      "code_challenge_method",
    ];

    for (const name of requiredParams) {
      if (
        params.getAll(name).length !== 1 ||
        !params.get(name)
      ) {
        return false;
      }
    }

    return (
      params.get("response_type") === "code" &&
      params.get("platform_id") === "mp" &&
      params.get("redirect_uri") === expectedRedirectUri &&
      params.get("code_challenge_method") === "S256" &&
      /^[A-Za-z0-9_-]{43}$/.test(
        params.get("state") || ""
      ) &&
      /^[A-Za-z0-9_-]{43}$/.test(
        params.get("code_challenge") || ""
      ) &&
      !params.has("code_verifier") &&
      !params.has("client_secret")
    );
  } catch {
    return false;
  }
}
