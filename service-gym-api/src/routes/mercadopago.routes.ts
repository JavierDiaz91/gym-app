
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

// Iniciar la vinculacion OAuth del gimnasio.
router.post(
  "/connect",
  authenticate,
  checkTenantStatus,
  requireRole("admin"),
  connectMercadoPago
);

// Callback OAuth autenticado desde Next.js.
router.post(
  "/callback",
  authenticate,
  checkTenantStatus,
  requireRole("admin"),
  mercadoPagoCallback
);

// Generar checkout de membresias.
router.post(
  "/create-preference",
  authenticate,
  checkTenantStatus,
  requireRole("admin", "member", "superadmin"),
  createPreference
);

// Recepcion de notificaciones de pago.
router.post(
  "/webhook",
  handleWebhook
);

export default router;
