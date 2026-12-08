-- KIVRA SaaS
-- Financial incidents registry
-- 2026-12-05

BEGIN;

SET LOCAL lock_timeout = '5s';

CREATE TABLE public.saas_mp_payment_incidents (

    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    invoice_id INTEGER,

    gym_id INTEGER,

    order_id UUID,

    mp_order_id VARCHAR(100),

    mp_payment_id VARCHAR(30),

    mp_seller_id VARCHAR(50),

    mp_application_id VARCHAR(50),

    external_reference VARCHAR(150),

    incident_type VARCHAR(50) NOT NULL,

    incident_key VARCHAR(200) NOT NULL,

    amount NUMERIC,

    currency VARCHAR(3),

    is_test BOOLEAN NOT NULL,

    status VARCHAR(30) NOT NULL DEFAULT 'open',

    details JSONB NOT NULL DEFAULT '{}'::JSONB,

    occurrences INTEGER NOT NULL DEFAULT 1,

    first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    resolved_at TIMESTAMPTZ,

    resolved_by INTEGER,

    resolution_notes TEXT,

    -- ==================================================
    -- Referential integrity
    -- ==================================================

    CONSTRAINT fk_saas_mp_incidents_invoice_gym
        FOREIGN KEY (invoice_id, gym_id)
        REFERENCES public.saas_invoices (id, gym_id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_saas_mp_incidents_order
        FOREIGN KEY (order_id)
        REFERENCES public.saas_mp_orders (id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_saas_mp_incidents_resolved_by
        FOREIGN KEY (resolved_by)
        REFERENCES public.users (id)
        ON DELETE RESTRICT,

    -- ==================================================
    -- Financial integrity
    -- ==================================================

    CONSTRAINT uq_saas_mp_incidents_key
        UNIQUE (incident_key),

    CONSTRAINT chk_saas_mp_incidents_invoice_context
        CHECK (
            (invoice_id IS NULL AND gym_id IS NULL)
            OR
            (invoice_id IS NOT NULL AND gym_id IS NOT NULL)
        ),

    CONSTRAINT chk_saas_mp_incidents_type
        CHECK (
            incident_type IN (
                'duplicate_payment',
                'amount_mismatch',
                'currency_mismatch',
                'seller_mismatch',
                'application_mismatch',
                'reference_mismatch',
                'invoice_not_found',
                'invoice_not_payable',
                'payment_method_conflict',
                'unknown_order',
                'uncertain_creation',
                'settlement_failed',
                'unexpected_payment',
                'refund_detected',
                'chargeback_detected'
            )
        ),

    CONSTRAINT chk_saas_mp_incidents_key
        CHECK (
            CHAR_LENGTH(BTRIM(incident_key))
            BETWEEN 1 AND 200
        ),

    CONSTRAINT chk_saas_mp_incidents_amount
        CHECK (
            amount IS NULL
            OR (
                amount >= 0
                AND amount::TEXT NOT IN (
                    'NaN',
                    'Infinity',
                    '-Infinity'
                )
            )
        ),

    CONSTRAINT chk_saas_mp_incidents_currency
        CHECK (
            currency IS NULL
            OR currency ~ '^[A-Z]{3}$'
        ),

    CONSTRAINT chk_saas_mp_incidents_status
        CHECK (
            status IN (
                'open',
                'under_review',
                'resolved'
            )
        ),

    CONSTRAINT chk_saas_mp_incidents_details
        CHECK (
            JSONB_TYPEOF(details) = 'object'
        ),

    CONSTRAINT chk_saas_mp_incidents_occurrences
        CHECK (
            occurrences >= 1
        ),

    CONSTRAINT chk_saas_mp_incidents_dates
        CHECK (
            last_seen_at >= first_seen_at
        ),

    CONSTRAINT chk_saas_mp_incidents_resolution
        CHECK (
            (
                status = 'resolved'
                AND resolved_at IS NOT NULL
                AND resolved_at >= first_seen_at
                AND resolved_by IS NOT NULL
                AND resolution_notes IS NOT NULL
                AND CHAR_LENGTH(
                    BTRIM(resolution_notes)
                ) BETWEEN 1 AND 2000
            )
            OR
            (
                status IN ('open', 'under_review')
                AND resolved_at IS NULL
                AND resolved_by IS NULL
                AND resolution_notes IS NULL
            )
        )
);

-- ======================================================
-- Indexes
-- ======================================================

CREATE INDEX idx_saas_mp_incidents_invoice
    ON public.saas_mp_payment_incidents (invoice_id);

CREATE INDEX idx_saas_mp_incidents_gym
    ON public.saas_mp_payment_incidents (gym_id);

CREATE INDEX idx_saas_mp_incidents_order
    ON public.saas_mp_payment_incidents (order_id);

CREATE INDEX idx_saas_mp_incidents_provider_order
    ON public.saas_mp_payment_incidents (mp_order_id);

CREATE INDEX idx_saas_mp_incidents_provider_payment
    ON public.saas_mp_payment_incidents (mp_payment_id);

CREATE INDEX idx_saas_mp_incidents_pending
    ON public.saas_mp_payment_incidents (
        last_seen_at DESC,
        id DESC
    )
    WHERE status IN ('open', 'under_review');

-- ======================================================
-- Restrict public access
-- ======================================================

REVOKE ALL
ON public.saas_mp_payment_incidents
FROM PUBLIC;

COMMIT;