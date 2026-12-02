
BEGIN;

-- KIVRA SaaS
-- Seguridad OAuth de Mercado Pago.
-- Una cuenta de Mercado Pago por gimnasio.

CREATE UNIQUE INDEX IF NOT EXISTS
    uq_tenant_payment_configs_provider_user
ON public.tenant_payment_configs (
    provider,
    mp_user_id
)
WHERE mp_user_id IS NOT NULL;

-- Estados temporales de autorización OAuth.
-- Permiten validar y consumir cada autorización una sola vez.

CREATE TABLE IF NOT EXISTS public.mercadopago_oauth_states (
    state_hash VARCHAR(64) PRIMARY KEY,

    browser_binding_hash VARCHAR(64) NOT NULL,

    gym_id INTEGER NOT NULL
        REFERENCES public.gyms(id) ON DELETE CASCADE,

    user_id INTEGER NOT NULL
        REFERENCES public.users(id) ON DELETE CASCADE,

    session_version INTEGER NOT NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    expires_at TIMESTAMPTZ NOT NULL,

    consumed_at TIMESTAMPTZ,

    CONSTRAINT mercadopago_oauth_state_expiration_check
        CHECK (expires_at > created_at)
);

CREATE INDEX IF NOT EXISTS
    idx_mercadopago_oauth_states_expires_at
ON public.mercadopago_oauth_states (expires_at);

REVOKE ALL ON TABLE public.mercadopago_oauth_states
FROM PUBLIC;

-- Coordinacion de renovaciones OAuth concurrentes.

ALTER TABLE public.tenant_payment_configs
    ADD COLUMN IF NOT EXISTS refresh_lock_id UUID,
    ADD COLUMN IF NOT EXISTS refresh_lock_until TIMESTAMPTZ;

COMMIT;
