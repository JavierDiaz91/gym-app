BEGIN;

CREATE TABLE public.mercadopago_preference_operations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    gym_id integer NOT NULL
        REFERENCES public.gyms(id),

    member_id integer NOT NULL
        REFERENCES public.members(id),

    plan_id integer NOT NULL
        REFERENCES public.membership_plans(id),

    subscription_id integer NOT NULL
        REFERENCES public.subscriptions(id),

    mp_oauth_generation integer NOT NULL,

    mp_seller_id varchar(64),

    use_test_credentials boolean NOT NULL DEFAULT false,

    external_reference text NOT NULL UNIQUE,

    preference_id text UNIQUE,

    status varchar(30) NOT NULL DEFAULT 'creating',

    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),

    updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),

    completed_at timestamptz,

    CONSTRAINT mp_preference_status_check
        CHECK (
            status IN (
                'creating',
                'created',
                'failed',
                'requires_review'
            )
        ),

    CONSTRAINT mp_preference_generation_check
        CHECK (mp_oauth_generation >= 0),

    CONSTRAINT mp_preference_seller_check
        CHECK (
            (
                mp_seller_id IS NOT NULL
                AND mp_seller_id ~ '^[0-9]+$'
            )
            OR (
                use_test_credentials = true
                AND mp_seller_id IS NULL
            )
        ),

    CONSTRAINT mp_preference_reference_check
        CHECK (
            length(btrim(external_reference)) > 0
        ),

    CONSTRAINT mp_preference_result_check
        CHECK (
            (
                status = 'created'
                AND preference_id IS NOT NULL
                AND length(btrim(preference_id)) > 0
            )
            OR (
                status IN ('creating', 'failed')
                AND preference_id IS NULL
            )
            OR status = 'requires_review'
        ),

    CONSTRAINT mp_preference_completion_check
        CHECK (
            (
                status IN ('created', 'failed')
                AND completed_at IS NOT NULL
            )
            OR (
                status IN ('creating', 'requires_review')
                AND completed_at IS NULL
            )
        ),

    CONSTRAINT mp_preference_dates_check
        CHECK (
            updated_at >= created_at
            AND (
                completed_at IS NULL
                OR (
                    completed_at >= created_at
                    AND completed_at <= updated_at
                )
            )
        )
);

-- Operaciones que impiden desconectar Mercado Pago.
CREATE INDEX mp_preference_pending_by_gym
ON public.mercadopago_preference_operations (
    gym_id,
    created_at
)
WHERE status IN ('creating', 'requires_review');

-- Evitar operaciones simultaneas sobre una misma membresia.
CREATE UNIQUE INDEX mp_preference_one_pending_subscription
ON public.mercadopago_preference_operations (
    subscription_id
)
WHERE status IN ('creating', 'requires_review');

-- Historial de preferencias por gimnasio.
CREATE INDEX mp_preference_history_by_gym
ON public.mercadopago_preference_operations (
    gym_id,
    created_at DESC
);

-- Historial de preferencias por membresia.
CREATE INDEX mp_preference_history_by_subscription
ON public.mercadopago_preference_operations (
    subscription_id,
    created_at DESC
);

-- Restringir el acceso directo a la tabla.
REVOKE ALL
ON TABLE public.mercadopago_preference_operations
FROM PUBLIC;

GRANT SELECT, INSERT, UPDATE
ON TABLE public.mercadopago_preference_operations
TO neondb_owner;

COMMIT;