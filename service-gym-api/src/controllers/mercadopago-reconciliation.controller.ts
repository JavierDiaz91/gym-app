import { Request, Response } from "express";
import {
  reconcileMercadoPagoOrder,
  MercadoPagoOrderError,
} from "../services/mercadopago-orders";

export async function reconcileOrder(
  req: Request,
  res: Response
) {
  res.setHeader("Cache-Control", "no-store");

  const testMode = process.env.MP_OAUTH_TEST_MODE;

  if (
    (testMode !== "true" && testMode !== "false") ||
    process.env.MP_ORDER_RECONCILIATION_ENABLED !== "true"
  ) {
    return res.status(503).json({
      code: "RECONCILIATION_DISABLED",
    });
  }

  const gymId = req.auth?.gymId;

  if (
    req.auth?.role !== "admin" ||
    req.auth.gymStatus !== "active" ||
    typeof gymId !== "number" ||
    !Number.isSafeInteger(gymId) ||
    gymId <= 0
  ) {
    return res.status(403).json({
      code: "FORBIDDEN",
    });
  }

  const mpOrderId = req.body?.mpOrderId;

  if (
    typeof mpOrderId !== "string" ||
    !/^ORD[A-Z0-9]{1,97}$/.test(mpOrderId)
  ) {
    return res.status(400).json({
      code: "INVALID_MP_ORDER_ID",
    });
  }

  try {
    const result = await reconcileMercadoPagoOrder(
      gymId,
      mpOrderId
    );

    if (result.status === "unknown") {
      return res.status(404).json({
        code: "ORDER_NOT_FOUND",
      });
    }

    console.info("[MP ORDER RECONCILIATION]", {
      gymId,
      actorUserId: req.auth.userId,
      mpOrderId,
      status: result.status,
    });

    return res.status(200).json(result);
  } catch (error) {
    console.warn("[MP ORDER RECONCILIATION FAILED]", {
      gymId,
      mpOrderId,
      code:
        error instanceof MercadoPagoOrderError
          ? error.code
          : "UNEXPECTED_ERROR",
    });

    return res.status(503).json({
      code: "RECONCILIATION_FAILED",
    });
  }
}