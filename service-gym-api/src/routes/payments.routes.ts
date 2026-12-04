
import { Router } from "express";

import {
  createPreference,
  handlePaymentReturn,
  handleWebhook,
} from "../controllers/mercadopago.controller";

import {
  authenticate,
  requireRole,
} from "../middlewares/auth";

import {
  checkTenantStatus,
  requireModule,
} from "../middlewares/checkTenantStatus";

const router = Router();

// Generar checkout de membresias.
router.post(
  "/create-preference",
  authenticate,
  checkTenantStatus,
  requireRole("admin", "member"),
  requireModule("payments"),
  createPreference
);

// Retorno publico del checkout de Mercado Pago.
router.get("/return", handlePaymentReturn);

// Recepcion de notificaciones de Mercado Pago.
router.post("/webhook", handleWebhook);

export default router;
