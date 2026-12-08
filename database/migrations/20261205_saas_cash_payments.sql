-- Kivra SaaS
-- Registro de pagos en efectivo
-- 2026-12-05

BEGIN;

SET LOCAL lock_timeout = '5s';

CREATE TABLE public.saas_cash_payments (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    invoice_id integer NOT NULL,
    gym_id integer NOT NULL,
    amount numeric NOT NULL,

    currency varchar(3) NOT NULL DEFAULT 'ARS',

    receipt_reference varchar(120),
    notes text NOT NULL,

    received_by integer NOT NULL,
    received_at timestamptz NOT NULL DEFAULT NOW(),
    created_at timestamptz NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_saas_cash_invoice
        UNIQUE (invoice_id),

    CONSTRAINT fk_saas_cash_invoice_gym
        FOREIGN KEY (invoice_id, gym_id)
        REFERENCES public.saas_invoices (id, gym_id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_saas_cash_received_by
        FOREIGN KEY (received_by)
        REFERENCES public.users (id)
        ON DELETE RESTRICT,

    CONSTRAINT chk_saas_cash_amount
        CHECK (
            amount > 0
            AND amount::text NOT IN (
                'NaN', 'Infinity', '-Infinity'
            )
        ),

    CONSTRAINT chk_saas_cash_currency
        CHECK (currency = 'ARS'),

    CONSTRAINT chk_saas_cash_notes
        CHECK (
            char_length(btrim(notes))
            BETWEEN 1 AND 1000
        ),

    CONSTRAINT chk_saas_cash_reference
        CHECK (
            receipt_reference IS NULL
            OR char_length(btrim(receipt_reference))
               BETWEEN 1 AND 120
        )
);

CREATE INDEX idx_saas_cash_gym_received
    ON public.saas_cash_payments (
        gym_id,
        received_at DESC
    );

REVOKE ALL ON TABLE public.saas_cash_payments
FROM PUBLIC;

COMMIT;