import type { Request, Response } from "express";

import {
  getMercadoPagoConnectionStatus,
} from "../services/mercadopago-connection";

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