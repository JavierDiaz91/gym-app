-- KIVRA SaaS
-- Mercado Pago Orders - Payment integrity
-- 2026-12-05

BEGIN;

SET LOCAL lock_timeout = '5s';

ALTER TABLE public.saas_mp_payments
ADD CONSTRAINT uq_saas_mp_payments_id_invoice_gym
UNIQUE (id, invoice_id, gym_id);

ALTER TABLE public.saas_mp_orders
DROP CONSTRAINT fk_saas_mp_orders_payment;

ALTER TABLE public.saas_mp_orders
ADD CONSTRAINT fk_saas_mp_orders_payment_context
FOREIGN KEY (payment_id, invoice_id, gym_id)
REFERENCES public.saas_mp_payments(
    id,
    invoice_id,
    gym_id
)
ON DELETE RESTRICT;

COMMIT;