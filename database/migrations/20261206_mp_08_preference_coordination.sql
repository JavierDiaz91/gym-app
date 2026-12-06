BEGIN;

-- =====================================================
-- 1. Reservar una operacion de Checkout Pro
-- =====================================================

CREATE OR REPLACE FUNCTION public.reserve_mp_preference_operation(
    p_operation_id uuid,
    p_gym_id integer,
    p_member_id integer,
    p_plan_id integer,
    p_subscription_id integer,
    p_expected_generation integer,
    p_expected_seller_id text,
    p_use_test_credentials boolean,
    p_external_reference text
)
RETURNS text
LANGUAGE plpgsql
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
    v_generation integer;
    v_seller_id text;
    v_disconnected_at timestamptz;
    v_config_exists boolean;
    v_operation_id uuid;
BEGIN
    -- Validar parametros obligatorios.
    IF p_operation_id IS NULL
       OR p_gym_id IS NULL
       OR p_member_id IS NULL
       OR p_plan_id IS NULL
       OR p_subscription_id IS NULL
       OR p_expected_generation IS NULL
       OR p_use_test_credentials IS NULL
       OR p_external_reference IS NULL
       OR length(btrim(p_external_reference)) = 0 THEN

        RETURN 'INVALID_CONTEXT';
    END IF;

    -- Bloqueo compartido con la desconexion y OAuth.
    SELECT g.mp_oauth_generation
    INTO v_generation
    FROM public.gyms g
    WHERE g.id = p_gym_id
      AND g.status = 'active'
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN 'INVALID_GYM';
    END IF;

    -- Impedir el uso de una autorizacion anterior.
    IF v_generation IS DISTINCT FROM p_expected_generation THEN
        RETURN 'AUTHORIZATION_CHANGED';
    END IF;

    -- Bloquear y verificar la configuracion.
    SELECT
        c.mp_user_id,
        c.disconnected_at
    INTO
        v_seller_id,
        v_disconnected_at
    FROM public.tenant_payment_configs c
    WHERE c.tenant_id = p_gym_id::text
      AND c.provider = 'mercadopago'
    FOR UPDATE;

    v_config_exists := FOUND;

    IF v_config_exists
       AND v_disconnected_at IS NOT NULL THEN

        RETURN 'ACCOUNT_DISCONNECTED';
    END IF;

    -- Las credenciales OAuth requieren una cuenta vinculada.
    IF NOT p_use_test_credentials THEN

        IF NOT v_config_exists
           OR v_seller_id IS NULL
           OR v_seller_id !~ '^[0-9]+$' THEN

            RETURN 'ACCOUNT_NOT_CONNECTED';
        END IF;

        IF v_seller_id IS DISTINCT FROM p_expected_seller_id THEN
            RETURN 'ACCOUNT_CHANGED';
        END IF;

    ELSE
        -- No asociar credenciales globales de prueba
        -- con el vendedor OAuth del gimnasio.
        v_seller_id := NULL;
    END IF;

    -- Validar pertenencia y estado de la membresia.
    PERFORM 1
    FROM public.subscriptions s
    INNER JOIN public.members m
        ON m.id = s.member_id
    INNER JOIN public.membership_plans p
        ON p.id = s.plan_id
    WHERE s.id = p_subscription_id
      AND m.id = p_member_id
      AND p.id = p_plan_id
      AND m.gym_id = p_gym_id
      AND p.gym_id = p_gym_id
      AND p.is_active = true
      AND s.payment_status = 'pending'
      AND s.status IN ('active', 'scheduled')
      AND s.end_date > public.kivra_today()
    FOR UPDATE OF s, m, p;

    IF NOT FOUND THEN
        RETURN 'INVALID_CHECKOUT_CONTEXT';
    END IF;

    -- Registrar la intencion antes de la solicitud HTTP.
    INSERT INTO public.mercadopago_preference_operations (
        id,
        gym_id,
        member_id,
        plan_id,
        subscription_id,
        mp_oauth_generation,
        mp_seller_id,
        use_test_credentials,
        external_reference,
        status
    )
    VALUES (
        p_operation_id,
        p_gym_id,
        p_member_id,
        p_plan_id,
        p_subscription_id,
        v_generation,
        v_seller_id,
        p_use_test_credentials,
        p_external_reference,
        'creating'
    )
    ON CONFLICT (subscription_id)
    WHERE status IN ('creating', 'requires_review')
    DO NOTHING
    RETURNING id INTO v_operation_id;

    IF v_operation_id IS NULL THEN
        RETURN 'PREFERENCE_PENDING';
    END IF;

    RETURN 'RESERVED';
END;
$function$;


-- =====================================================
-- 2. Registrar el resultado de una operacion
-- =====================================================

CREATE OR REPLACE FUNCTION public.complete_mp_preference_operation(
    p_operation_id uuid,
    p_gym_id integer,
    p_status text,
    p_preference_id text
)
RETURNS text
LANGUAGE plpgsql
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
    v_now timestamptz;
    v_operation_id uuid;
BEGIN
    IF p_status IS NULL
       OR p_status NOT IN (
           'created',
           'failed',
           'requires_review'
       ) THEN

        RETURN 'INVALID_STATUS';
    END IF;

    IF p_status = 'created'
       AND (
           p_preference_id IS NULL
           OR length(btrim(p_preference_id)) = 0
       ) THEN

        RETURN 'INVALID_PREFERENCE_ID';
    END IF;

    IF p_status = 'failed'
       AND p_preference_id IS NOT NULL THEN

        RETURN 'INVALID_PREFERENCE_ID';
    END IF;

    v_now := clock_timestamp();

    UPDATE public.mercadopago_preference_operations
    SET
        status = p_status,
        preference_id = p_preference_id,
        updated_at = v_now,
        completed_at = CASE
            WHEN p_status IN ('created', 'failed')
                THEN v_now
            ELSE NULL
        END
    WHERE id = p_operation_id
      AND gym_id = p_gym_id
      AND status = 'creating'
    RETURNING id INTO v_operation_id;

    IF v_operation_id IS NULL THEN
        RETURN 'OPERATION_NOT_AVAILABLE';
    END IF;

    RETURN 'UPDATED';
END;
$function$;


-- =====================================================
-- 3. Actualizar la desconexion de Mercado Pago
-- =====================================================

CREATE OR REPLACE FUNCTION public.disconnect_gym_mercadopago(
    p_gym_id integer,
    p_actor_user_id integer,
    p_session_version integer
)
RETURNS text
LANGUAGE plpgsql
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
    v_config_id uuid;
    v_seller_id text;
    v_disconnected_at timestamptz;
    v_now timestamptz;
    v_generation integer;
    v_config_exists boolean;
BEGIN
    -- Validar administrador y bloquear gimnasio.
    SELECT g.mp_oauth_generation
    INTO v_generation
    FROM public.users u
    INNER JOIN public.gyms g
        ON g.id = u.gym_id
    WHERE u.id = p_actor_user_id
      AND u.gym_id = p_gym_id
      AND u.role = 'admin'
      AND u.session_version = p_session_version
      AND g.status = 'active'
      AND public.kivra_gym_module_enabled(
          g.id,
          'payments'::text,
          'admin'::text
      ) = true
    FOR UPDATE OF g, u;

    IF NOT FOUND THEN
        RETURN 'FORBIDDEN';
    END IF;

    -- Bloquear configuracion de Mercado Pago.
    SELECT
        id,
        mp_user_id,
        disconnected_at
    INTO
        v_config_id,
        v_seller_id,
        v_disconnected_at
    FROM public.tenant_payment_configs
    WHERE tenant_id = p_gym_id::text
      AND provider = 'mercadopago'
    FOR UPDATE;

    v_config_exists := FOUND;

    -- Proteger operaciones de Checkout Pro.
    IF EXISTS (
        SELECT 1
        FROM public.mercadopago_preference_operations
        WHERE gym_id = p_gym_id
          AND status IN (
              'creating',
              'requires_review'
          )
    ) THEN

        RETURN 'PENDING_PREFERENCES';
    END IF;

    -- Conservar la proteccion existente de Orders.
    IF v_config_exists
       AND v_disconnected_at IS NULL THEN

        IF EXISTS (
            SELECT 1
            FROM public.mercadopago_orders
            WHERE gym_id = p_gym_id
              AND status IN (
                  'creating',
                  'created',
                  'settling',
                  'requires_review'
              )
        ) THEN

            RETURN 'PENDING_ORDERS';
        END IF;

    END IF;

    v_now := clock_timestamp();

    -- Invalidar generaciones OAuth anteriores.
    UPDATE public.gyms
    SET mp_oauth_generation = mp_oauth_generation + 1
    WHERE id = p_gym_id
    RETURNING mp_oauth_generation
    INTO v_generation;

    -- Invalidar autorizaciones pendientes.
    UPDATE public.mercadopago_oauth_states
    SET consumed_at = v_now
    WHERE gym_id = p_gym_id
      AND consumed_at IS NULL;

    IF NOT v_config_exists THEN
        RETURN 'NOT_CONNECTED';
    END IF;

    IF v_disconnected_at IS NOT NULL THEN
        RETURN 'ALREADY_DISCONNECTED';
    END IF;

    -- Desconexion local sin eliminar credenciales.
    UPDATE public.tenant_payment_configs
    SET disconnected_at = v_now,
        updated_at = v_now
    WHERE id = v_config_id;

    -- Auditoria de desconexion efectiva.
    INSERT INTO public.saas_audit_log (
        actor_user_id,
        action,
        entity_type,
        entity_id,
        gym_id,
        details
    )
    VALUES (
        p_actor_user_id,
        'mercadopago_disconnected',
        'tenant_payment_config',
        v_config_id::text,
        p_gym_id,
        jsonb_build_object(
            'provider', 'mercadopago',
            'mp_user_id', v_seller_id,
            'disconnected_at', v_now,
            'credentials_retained', true,
            'disconnect_type', 'local',
            'oauth_generation', v_generation
        )
    );

    RETURN 'DISCONNECTED';
END;
$function$;


-- =====================================================
-- 4. Restringir permisos de ejecucion
-- =====================================================

REVOKE EXECUTE
ON FUNCTION public.reserve_mp_preference_operation(
    uuid,
    integer,
    integer,
    integer,
    integer,
    integer,
    text,
    boolean,
    text
)
FROM PUBLIC;

GRANT EXECUTE
ON FUNCTION public.reserve_mp_preference_operation(
    uuid,
    integer,
    integer,
    integer,
    integer,
    integer,
    text,
    boolean,
    text
)
TO neondb_owner;


REVOKE EXECUTE
ON FUNCTION public.complete_mp_preference_operation(
    uuid,
    integer,
    text,
    text
)
FROM PUBLIC;

GRANT EXECUTE
ON FUNCTION public.complete_mp_preference_operation(
    uuid,
    integer,
    text,
    text
)
TO neondb_owner;


REVOKE EXECUTE
ON FUNCTION public.disconnect_gym_mercadopago(
    integer,
    integer,
    integer
)
FROM PUBLIC;

GRANT EXECUTE
ON FUNCTION public.disconnect_gym_mercadopago(
    integer,
    integer,
    integer
)
TO neondb_owner;

COMMIT;