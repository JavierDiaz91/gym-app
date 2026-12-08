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
    const rows = await sql`
      SELECT
        mp_user_id,
        disconnected_at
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

    // Una cuenta desconectada localmente no debe
    // mostrarse como vinculada.
    if (rows[0].disconnected_at != null) {
      return "not_connected";
    }

    const sellerId = String(
      rows[0].mp_user_id ?? ""
    ).trim();

    if (!/^\d+$/.test(sellerId)) {
      return "reauthorization_required";
    }

    const accessToken =
      await getMercadoPagoAccessToken(gymId);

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

    if (!response.ok) {
      return "unavailable";
    }

    const account = await response.json();

    if (String(account?.id ?? "") !== sellerId) {
      return "unavailable";
    }

    // Confirmar que la cuenta sigue habilitada
    // despues de consultar al proveedor.
    const [currentConfig] = await sql`
      SELECT mp_user_id, disconnected_at
      FROM public.tenant_payment_configs
      WHERE tenant_id = ${String(gymId)}
        AND provider = 'mercadopago'
      LIMIT 1
    `;

    if (
      !currentConfig ||
      currentConfig.disconnected_at != null
    ) {
      return "not_connected";
    }

    if (
      String(currentConfig.mp_user_id ?? "") !== sellerId
    ) {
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