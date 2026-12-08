
BEGIN;

ALTER TABLE public.mercadopago_orders
ADD COLUMN request_payload JSONB,
ADD COLUMN creation_attempts INTEGER NOT NULL DEFAULT 0,
ADD COLUMN last_attempt_at TIMESTAMPTZ,
ADD COLUMN last_error_code VARCHAR(100),
ADD COLUMN creation_lock_id UUID,
ADD COLUMN creation_lock_until TIMESTAMPTZ;

ALTER TABLE public.mercadopago_orders
ADD CONSTRAINT mp_orders_creation_attempts_check
CHECK (creation_attempts >= 0);

ALTER TABLE public.mercadopago_orders
ADD CONSTRAINT mp_orders_request_payload_check
CHECK (
    request_payload IS NULL
    OR jsonb_typeof(request_payload) = 'object'
);

ALTER TABLE public.mercadopago_orders
ADD CONSTRAINT mp_orders_creation_lock_check
CHECK (
    (
        creation_lock_id IS NULL
        AND creation_lock_until IS NULL
    )
    OR
    (
        creation_lock_id IS NOT NULL
        AND creation_lock_until IS NOT NULL
    )
);

COMMIT;
