BEGIN;

CREATE TABLE public.mercadopago_orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    gym_id INTEGER NOT NULL,

    member_id INTEGER NOT NULL
        REFERENCES public.members(id),

    plan_id INTEGER NOT NULL
        REFERENCES public.membership_plans(id),

    subscription_id INTEGER NOT NULL
        REFERENCES public.subscriptions(id),

    mp_order_id VARCHAR(100) UNIQUE,
    mp_seller_id VARCHAR(50) NOT NULL,
    mp_application_id VARCHAR(50) NOT NULL,

    external_reference VARCHAR(150) NOT NULL UNIQUE,

    idempotency_key UUID NOT NULL UNIQUE
        DEFAULT gen_random_uuid(),

    amount NUMERIC(12,2) NOT NULL
        CHECK (amount > 0),

    currency VARCHAR(3) NOT NULL DEFAULT 'ARS'
        CHECK (currency = 'ARS'),

    status VARCHAR(30) NOT NULL DEFAULT 'creating'
        CHECK (
            status IN (
                'creating',
                'created',
                'processed',
                'failed',
                'cancelled',
                'expired',
                'requires_review'
            )
        ),

    mp_status VARCHAR(50),
    mp_status_detail VARCHAR(100),
    checkout_url TEXT,

    payment_id INTEGER UNIQUE
        REFERENCES public.payments(id),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    processed_at TIMESTAMPTZ
);

CREATE INDEX idx_mp_orders_gym
    ON public.mercadopago_orders(gym_id);

CREATE INDEX idx_mp_orders_member
    ON public.mercadopago_orders(member_id);

CREATE INDEX idx_mp_orders_status
    ON public.mercadopago_orders(status);

CREATE UNIQUE INDEX ux_mp_orders_open_subscription
    ON public.mercadopago_orders(subscription_id)
    WHERE status IN (
        'creating',
        'created',
        'requires_review'
    );

REVOKE ALL ON public.mercadopago_orders FROM PUBLIC;

COMMIT;
