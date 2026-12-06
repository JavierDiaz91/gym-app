import type { Request, Response } from "express";

import { sql } from "../db/neon";

import {
  getMercadoPagoConnectionStatus,
} from "../services/mercadopago-connection";

// ======================================================
// Consultar estado de vinculacion
// ======================================================

export async function mercadoPagoConnectionStatus(
  req: Request,
  res: Response
) {
  res.setHeader("Cache-Control", "no-store");

  const gymId = req.auth?.gymId;

  if (
    req.auth?.role !== "admin" ||
    typeof gymId !== "number" ||
    !Number.isSafeInteger(gymId) ||
    gymId <= 0
  ) {
    return res.status(403).json({
      success: false,
      code: "FORBIDDEN",
    });
  }

  try {
    const status =
      await getMercadoPagoConnectionStatus(gymId);

    return res.status(200).json({
      success: true,
      status,
    });
  } catch {
    return res.status(503).json({
      success: false,
      status: "unavailable",
    });
  }
}

// ======================================================
// Desconexion segura de Mercado Pago
// ======================================================

export async function disconnectMercadoPago(
  req: Request,
  res: Response
) {
  res.setHeader("Cache-Control", "no-store");

  const auth = req.auth;

  if (
    !auth ||
    auth.role !== "admin" ||
    auth.gymStatus !== "active" ||
    typeof auth.gymId !== "number" ||
    !Number.isSafeInteger(auth.gymId) ||
    auth.gymId <= 0 ||
    !Number.isSafeInteger(auth.userId) ||
    auth.userId <= 0 ||
    !Number.isSafeInteger(auth.sessionVersion) ||
    auth.sessionVersion < 0
  ) {
    return res.status(403).json({
      success: false,
      code: "FORBIDDEN",
      error: "No tiene permisos para desconectar Mercado Pago.",
    });
  }

  try {
    const [row] = await sql`
      SELECT public.disconnect_gym_mercadopago(
        ${auth.gymId}::integer,
        ${auth.userId}::integer,
        ${auth.sessionVersion}::integer
      ) AS result
    `;

    const result = String(row?.result ?? "");

    switch (result) {
      case "DISCONNECTED":
        return res.status(200).json({
          success: true,
          code: "DISCONNECTED",
          status: "not_connected",
          message: "Mercado Pago fue desconectado correctamente.",
        });

      case "ALREADY_DISCONNECTED":
      case "NOT_CONNECTED":
        return res.status(200).json({
          success: true,
          code: result,
          status: "not_connected",
          message: "Mercado Pago ya se encuentra desconectado.",
        });
      case "PENDING_ORDERS":
        return res.status(409).json({
          success: false,
          code: "PENDING_ORDERS",
          error:
            "Existen ordenes pendientes de pago o revision. Debe resolverlas antes de desconectar Mercado Pago.",
        });

      case "PENDING_PREFERENCES":
        return res.status(409).json({
          success: false,
          code: "PENDING_PREFERENCES",
          error:
            "Existen operaciones de pago pendientes de confirmacion o revision. Debe resolverlas antes de desconectar Mercado Pago.",
        });

      case "FORBIDDEN":
        return res.status(403).json({
          success: false,
          code: "FORBIDDEN",
          error: "No tiene permisos para realizar esta operacion.",
        });

      default:
        console.error("[MP DISCONNECT] Unexpected result", {
          gymId: auth.gymId,
        });

        return res.status(500).json({
          success: false,
          code: "MP_DISCONNECT_ERROR",
          error: "No se pudo desconectar Mercado Pago.",
        });
    }

  } catch (error) {
    console.error("[MP DISCONNECT]", {
      gymId: auth.gymId,
      errorName:
        error instanceof Error
          ? error.name
          : "UnknownError",
    });

    return res.status(500).json({
      success: false,
      code: "MP_DISCONNECT_ERROR",
      error: "No se pudo desconectar Mercado Pago.",
    });
  }
}