-- KIVRA SaaS
-- Financial incidents context integrity
-- 2026-12-05

BEGIN;

SET LOCAL lock_timeout = '5s';

-- ======================================================
-- Composite order identity
-- ======================================================

ALTER TABLE public.saas_mp_orders
ADD CONSTRAINT uq_saas_mp_orders_id_invoice_gym
UNIQUE (id, invoice_id, gym_id);

-- ======================================================
-- Replace independent order reference
-- ======================================================

ALTER TABLE public.saas_mp_payment_incidents
DROP CONSTRAINT fk_saas_mp_incidents_order;

ALTER TABLE public.saas_mp_payment_incidents
ADD CONSTRAINT fk_saas_mp_incidents_order_context
FOREIGN KEY (order_id, invoice_id, gym_id)
REFERENCES public.saas_mp_orders (
    id,
    invoice_id,
    gym_id
)
ON DELETE RESTRICT;

-- ======================================================
-- Require invoice context when linking a local order
-- ======================================================

ALTER TABLE public.saas_mp_payment_incidents
ADD CONSTRAINT chk_saas_mp_incidents_order_context
CHECK (
    order_id IS NULL
    OR (
        invoice_id IS NOT NULL
        AND gym_id IS NOT NULL
    )
);

COMMIT;