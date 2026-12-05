BEGIN;

ALTER TABLE public.mercadopago_orders
    ADD COLUMN IF NOT EXISTS reconciliation_attempts
        integer NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS last_reconciliation_at
        timestamptz,
    ADD COLUMN IF NOT EXISTS next_reconciliation_at
        timestamptz NOT NULL DEFAULT now(),
    ADD COLUMN IF NOT EXISTS reconciliation_last_error_code
        varchar(100);

CREATE TABLE IF NOT EXISTS public.mercadopago_reconciliation_jobs (
    job_name varchar(100) PRIMARY KEY,
    lock_id uuid,
    lock_until timestamptz,
    last_started_at timestamptz,
    last_finished_at timestamptz,
    updated_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT mp_reconciliation_job_lock_check
        CHECK (
            (lock_id IS NULL AND lock_until IS NULL)
            OR
            (lock_id IS NOT NULL AND lock_until IS NOT NULL)
        )
);

INSERT INTO public.mercadopago_reconciliation_jobs (
    job_name
)
VALUES (
    'mercadopago-orders'
)
ON CONFLICT (job_name) DO NOTHING;

CREATE INDEX IF NOT EXISTS idx_mp_orders_reconciliation_pending
ON public.mercadopago_orders (
    next_reconciliation_at,
    created_at,
    id
)
WHERE status = 'created'
  AND mp_order_id IS NOT NULL
  AND payment_id IS NULL;

COMMIT;