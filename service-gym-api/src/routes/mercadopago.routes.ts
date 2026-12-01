import { Router } from "express";
import {
  connectMercadoPago,
  mercadoPagoCallback,
  createPreference,
  handleWebhook,
} from "../controllers/mercadopago.controller";

import {
  authenticate,
  requireRole,
} from "../middlewares/auth";

import {
  checkTenantStatus,
} from "../middlewares/checkTenantStatus";

const router = Router();

// Iniciar la vinculación OAuth del gimnasio.
router.post(
  "/connect",
  authenticate,
  checkTenantStatus,
  requireRole("admin"),
  connectMercadoPago
);

// Callback externo de Mercado Pago.
router.get(
  "/callback",
  mercadoPagoCallback
);

// Generar checkout de membresías.
router.post(
  "/create-preference",
  authenticate,
  checkTenantStatus,
  requireRole("admin", "member", "superadmin"),
  createPreference
);

// Recepción de notificaciones de pago.
router.post(
  "/webhook",
  handleWebhook
);

export default router;