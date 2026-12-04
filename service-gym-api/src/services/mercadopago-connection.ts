import { sql } from "../db/neon";

import {
  getMercadoPagoAccessToken,
  MercadoPagoTokenError,
} from "./mercadopago-tokens";

export type MercadoPagoConnectionStatus =
  | "not_connected"
  | "connected"
  | "reauthorization_required"
  | "unavailable";

export async function getMercadoPagoConnectionStatus(
  gymId: number
): Promise<MercadoPagoConnectionStatus> {
  if (!Number.isSafeInteger(gymId) || gymId <= 0) {
    return "unavailable";
  }

  try {
    // Consultar exclusivamente la cuenta del gimnasio.
    const rows = await sql`
      SELECT mp_user_id
      FROM public.tenant_payment_configs
      WHERE tenant_id = ${String(gymId)}
        AND provider = 'mercadopago'
      LIMIT 2
    `;

    if (rows.length === 0) {
      return "not_connected";
    }

    if (rows.length !== 1) {
      return "unavailable";
    }

    const sellerId = String(
      rows[0].mp_user_id ?? ""
    ).trim();

    if (!/^\d+$/.test(sellerId)) {
      return "reauthorization_required";
    }

    // Reutilizar el servicio seguro de credenciales.
    // Si corresponde, renovara el token automaticamente.
    const accessToken =
      await getMercadoPagoAccessToken(gymId);

    // Verificar la cuenta directamente con Mercado Pago.
    const response = await fetch(
      "https://api.mercadopago.com/users/me",
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: "application/json",
        },
        redirect: "error",
        signal: AbortSignal.timeout(10000),
      }
    );

    // No confundir un error del proveedor con
    // una cuenta definitivamente desvinculada.
    if (!response.ok) {
      return "unavailable";
    }

    const account = await response.json();

    if (String(account?.id ?? "") !== sellerId) {
      return "unavailable";
    }

    return "connected";

  } catch (error) {
    if (error instanceof MercadoPagoTokenError) {
      switch (error.code) {
        case "ACCOUNT_NOT_CONNECTED":
          return "not_connected";

        case "RECONNECT_REQUIRED":
          return "reauthorization_required";

        default:
          return "unavailable";
      }
    }

    return "unavailable";
  }
}