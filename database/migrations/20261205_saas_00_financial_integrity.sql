-- Kivra SaaS
-- Financial integrity hardening
-- 2026-12-05

BEGIN;

SET LOCAL lock_timeout = '5s';

-- 1. Composite identity for invoices.

ALTER TABLE public.saas_invoices
ADD CONSTRAINT uq_saas_invoices_id_gym
UNIQUE (id, gym_id);

-- 2. Mercado Pago tenant integrity.

ALTER TABLE public.saas_mp_payments
ADD CONSTRAINT fk_saas_mp_invoice_gym
FOREIGN KEY (invoice_id, gym_id)
REFERENCES public.saas_invoices (id, gym_id)
ON DELETE RESTRICT;

-- 3. Bank transfer tenant integrity.

ALTER TABLE public.saas_transfer_submissions
ADD CONSTRAINT fk_saas_transfer_invoice_gym
FOREIGN KEY (invoice_id, gym_id)
REFERENCES public.saas_invoices (id, gym_id)
ON DELETE RESTRICT;

-- 4. Valid invoice amounts.

ALTER TABLE public.saas_invoices
ADD CONSTRAINT chk_saas_invoice_finite_amount
CHECK (
    amount >= 0
    AND amount::text NOT IN (
        'NaN', 'Infinity', '-Infinity'
    )
);

-- 5. Valid Mercado Pago amounts.

ALTER TABLE public.saas_mp_payments
ADD CONSTRAINT chk_saas_mp_finite_amount
CHECK (
    amount > 0
    AND amount::text NOT IN (
        'NaN', 'Infinity', '-Infinity'
    )
);

COMMIT;