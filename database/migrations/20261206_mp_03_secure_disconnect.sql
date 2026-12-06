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
BEGIN
    -- 1. Validar administrador, gimnasio y sesion.
    PERFORM 1
    FROM public.users u
    INNER JOIN public.gyms g
        ON g.id = u.gym_id
    WHERE u.id = p_actor_user_id
      AND u.gym_id = p_gym_id
      AND u.role = 'admin'
      AND u.session_version = p_session_version
      AND g.status = 'active';

    IF NOT FOUND THEN
        RETURN 'FORBIDDEN';
    END IF;

    -- 2. Bloquear la configuracion de Mercado Pago.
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

    IF NOT FOUND THEN
        RETURN 'NOT_CONNECTED';
    END IF;

    -- 3. Garantizar idempotencia.
    IF v_disconnected_at IS NOT NULL THEN
        RETURN 'ALREADY_DISCONNECTED';
    END IF;

    -- 4. Impedir desconexion con ordenes abiertas.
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

    v_now := clock_timestamp();

    -- 5. Registrar la desconexion local.
    UPDATE public.tenant_payment_configs
    SET disconnected_at = v_now,
        updated_at = v_now
    WHERE id = v_config_id;

    -- 6. Invalidar autorizaciones OAuth no consumidas.
    UPDATE public.mercadopago_oauth_states
    SET consumed_at = v_now
    WHERE gym_id = p_gym_id
      AND consumed_at IS NULL;

    -- 7. Registrar auditoria sin exponer credenciales.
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
            'disconnect_type', 'local'
        )
    );

    RETURN 'DISCONNECTED';
END;
$function$;