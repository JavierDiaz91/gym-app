-- KIVRA SaaS
-- Mercado Pago Orders - Financial infrastructure
-- 2026-12-05

BEGIN;

SET LOCAL lock_timeout = '5s';

-- =====================================================
-- 1. SaaS Mercado Pago orders
-- =====================================================

CREATE TABLE public.saas_mp_orders (

    id UUID PRIMARY KEY
        DEFAULT gen_random_uuid(),

    invoice_id INTEGER NOT NULL,
    gym_id INTEGER NOT NULL,

    -- Mercado Pago identity

    mp_order_id VARCHAR(100) UNIQUE,

    mp_seller_id VARCHAR(50) NOT NULL,

    mp_application_id VARCHAR(50) NOT NULL,

    external_reference VARCHAR(150) NOT NULL UNIQUE,

    idempotency_key UUID NOT NULL UNIQUE
        DEFAULT gen_random_uuid(),

    is_test BOOLEAN NOT NULL,

    -- Financial information

    amount NUMERIC NOT NULL,

    currency VARCHAR(3) NOT NULL
        DEFAULT 'ARS',

    -- Internal lifecycle

    status VARCHAR(30) NOT NULL
        DEFAULT 'creating',

    mp_status VARCHAR(50),

    mp_status_detail VARCHAR(100),

    checkout_url TEXT,

    -- Payment settlement

    payment_id BIGINT UNIQUE,

    settlement_transaction_id VARCHAR(30),

    -- Creation and recovery

    request_payload JSONB,

    creation_attempts INTEGER NOT NULL
        DEFAULT 0,

    last_attempt_at TIMESTAMPTZ,

    last_error_code VARCHAR(100),

    creation_lock_id UUID,

    creation_lock_until TIMESTAMPTZ,

    -- Automatic reconciliation

    reconciliation_attempts INTEGER NOT NULL
        DEFAULT 0,

    last_reconciliation_at TIMESTAMPTZ,

    next_reconciliation_at TIMESTAMPTZ NOT NULL
        DEFAULT NOW(),

    reconciliation_last_error_code VARCHAR(100),

    -- Lifecycle timestamps

    created_at TIMESTAMPTZ NOT NULL
        DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL
        DEFAULT NOW(),

    expires_at TIMESTAMPTZ,

    processed_at TIMESTAMPTZ,

    -- =================================================
    -- Financial and tenant integrity
    -- =================================================

    CONSTRAINT fk_saas_mp_orders_invoice_gym
        FOREIGN KEY (invoice_id, gym_id)
        REFERENCES public.saas_invoices(id, gym_id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_saas_mp_orders_payment
        FOREIGN KEY (payment_id)
        REFERENCES public.saas_mp_payments(id)
        ON DELETE RESTRICT,

    CONSTRAINT chk_saas_mp_orders_amount
        CHECK (
            amount > 0
            AND amount::TEXT NOT IN (
                'NaN',
                'Infinity',
                '-Infinity'
            )
            AND amount = ROUND(amount, 2)
        ),

    CONSTRAINT chk_saas_mp_orders_currency
        CHECK (currency = 'ARS'),

    -- =================================================
    -- Provider identity
    -- =================================================

    CONSTRAINT chk_saas_mp_orders_provider_order_id
        CHECK (
            mp_order_id IS NULL
            OR mp_order_id ~ '^ORD[A-Z0-9]{1,97}$'
        ),

    CONSTRAINT chk_saas_mp_orders_seller
        CHECK (
            mp_seller_id ~ '^[0-9]{1,50}$'
        ),

    CONSTRAINT chk_saas_mp_orders_application
        CHECK (
            mp_application_id ~ '^[0-9]{1,50}$'
        ),

    CONSTRAINT chk_saas_mp_orders_reference
        CHECK (
            char_length(btrim(external_reference))
                BETWEEN 1 AND 150
        ),

    -- =================================================
    -- Internal lifecycle
    -- =================================================

    CONSTRAINT chk_saas_mp_orders_status
        CHECK (
            status IN (
                'creating',
                'created',
                'settling',
                'processed',
                'failed',
                'cancelled',
                'expired',
                'requires_review'
            )
        ),

    CONSTRAINT chk_saas_mp_orders_settlement
        CHECK (
            (
                status = 'settling'
                AND settlement_transaction_id IS NOT NULL
                AND settlement_transaction_id
                    ~ '^[0-9]{1,30}$'
            )
            OR
            (
                status <> 'settling'
                AND settlement_transaction_id IS NULL
            )
        ),

    CONSTRAINT chk_saas_mp_orders_processed
        CHECK (
            (
                status = 'processed'
                AND payment_id IS NOT NULL
                AND processed_at IS NOT NULL
            )
            OR
            (
                status <> 'processed'
                AND payment_id IS NULL
                AND processed_at IS NULL
            )
        ),

    CONSTRAINT chk_saas_mp_orders_remote_identity
        CHECK (
            status NOT IN (
                'created',
                'settling',
                'processed'
            )
            OR mp_order_id IS NOT NULL
        ),

    -- =================================================
    -- Creation and recovery integrity
    -- =================================================

    CONSTRAINT chk_saas_mp_orders_creation_attempts
        CHECK (creation_attempts >= 0),

    CONSTRAINT chk_saas_mp_orders_request_payload
        CHECK (
            request_payload IS NULL
            OR jsonb_typeof(request_payload) = 'object'
        ),

    CONSTRAINT chk_saas_mp_orders_creation_lock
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
        ),

    -- =================================================
    -- Reconciliation integrity
    -- =================================================

    CONSTRAINT chk_saas_mp_orders_reconciliation_attempts
        CHECK (reconciliation_attempts >= 0),

    CONSTRAINT chk_saas_mp_orders_expiration
        CHECK (
            expires_at IS NULL
            OR expires_at > created_at
        )
);

-- =====================================================
-- 2. Operational indexes
-- =====================================================

CREATE INDEX idx_saas_mp_orders_gym
    ON public.saas_mp_orders(gym_id);

CREATE INDEX idx_saas_mp_orders_invoice
    ON public.saas_mp_orders(invoice_id);

CREATE INDEX idx_saas_mp_orders_status
    ON public.saas_mp_orders(status);

-- =====================================================
-- 3. Only one open order per invoice
-- =====================================================

CREATE UNIQUE INDEX ux_saas_mp_orders_open_invoice
    ON public.saas_mp_orders(invoice_id)
    WHERE status IN (
        'creating',
        'created',
        'settling',
        'requires_review'
    );

-- =====================================================
-- 4. Automatic reconciliation queue
-- =====================================================

CREATE INDEX idx_saas_mp_orders_reconciliation_pending
    ON public.saas_mp_orders(
        next_reconciliation_at,
        created_at,
        id
    )
    WHERE status IN (
        'created',
        'requires_review'
    )
    AND mp_order_id IS NOT NULL
    AND payment_id IS NULL;

-- =====================================================
-- 5. Restrict public access
-- =====================================================

REVOKE ALL ON public.saas_mp_orders FROM PUBLIC;

COMMIT;