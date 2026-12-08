import { Router } from "express";

import {
  connectMercadoPago,
  mercadoPagoCallback,
  createPreference,
  handleWebhook,
  getMemberPaymentAvailability,
} from "../controllers/mercadopago.controller";

import {
  mercadoPagoConnectionStatus,
  disconnectMercadoPago,
} from "../controllers/mercadopago-connection.controller";

import {
  reconcileOrder,
} from "../controllers/mercadopago-reconciliation.controller";

import {
  authenticate,
  requireRole,
} from "../middlewares/auth";

import {
  checkTenantStatus,
  requireModule,
} from "../middlewares/checkTenantStatus";



const router = Router();

// Consultar disponibilidad de pagos online del alumno.
router.get(
  "/payment-availability",
  authenticate,
  checkTenantStatus,
  requireRole("member"),
  getMemberPaymentAvailability
);

// Consultar el estado de vinculacion del gimnasio.
router.get(
  "/connection-status",
  authenticate,
  checkTenantStatus,
  requireRole("admin"),
  requireModule("payments"),
  mercadoPagoConnectionStatus
);

// Iniciar la vinculacion OAuth del gimnasio.
router.post(
  "/connect",
  authenticate,
  checkTenantStatus,
  requireRole("admin"),
  requireModule("payments"),
  connectMercadoPago
);

// Desconectar Mercado Pago de forma segura.
router.post(
  "/disconnect",
  authenticate,
  checkTenantStatus,
  requireRole("admin"),
  requireModule("payments"),
  disconnectMercadoPago
);

// Callback OAuth autenticado desde Next.js.
router.post(
  "/callback",
  authenticate,
  checkTenantStatus,
  requireRole("admin"),
  requireModule("payments"),
  mercadoPagoCallback
);

// Generar checkout de membresias.
router.post(
  "/create-preference",
  authenticate,
  checkTenantStatus,
  requireRole("admin", "member"),
  requireModule("payments"),
  createPreference
);

// Conciliacion manual de ordenes.
router.post(
  "/reconcile-order",
  authenticate,
  checkTenantStatus,
  requireRole("admin"),
  requireModule("payments"),
  reconcileOrder
);

// Recepcion de notificaciones de pago.
router.post(
  "/webhook",
  handleWebhook
);

export default router;