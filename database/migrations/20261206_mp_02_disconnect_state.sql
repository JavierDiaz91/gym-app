ALTER TABLE public.tenant_payment_configs
ADD COLUMN IF NOT EXISTS disconnected_at timestamptz DEFAULT NULL;

COMMENT ON COLUMN public.tenant_payment_configs.disconnected_at
IS 'Fecha de desconexion local. Las credenciales se conservan para conciliacion financiera.';

CREATE OR REPLACE FUNCTION public.guard_mp_order_creation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'pg_catalog', 'public'
AS $function$
BEGIN
    -- Validar y bloquear la configuracion de Mercado Pago.
    PERFORM 1
    FROM public.tenant_payment_configs
    WHERE tenant_id = NEW.gym_id::text
      AND provider = 'mercadopago'
      AND mp_user_id = NEW.mp_seller_id
      AND live_mode = true
      AND disconnected_at IS NULL
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'ORDER_MP_ACCOUNT_NOT_CONNECTED';
    END IF;

    -- Conservar la proteccion existente del alumno.
    PERFORM 1
    FROM public.members
    WHERE id = NEW.member_id
      AND gym_id = NEW.gym_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'ORDER_MEMBER_NOT_FOUND';
    END IF;

    -- Conservar la validacion de la membresia.
    PERFORM 1
    FROM public.subscriptions s
    INNER JOIN public.membership_plans p
        ON p.id = s.plan_id
    WHERE s.id = NEW.subscription_id
      AND s.member_id = NEW.member_id
      AND s.plan_id = NEW.plan_id
      AND p.gym_id = NEW.gym_id
      AND p.access_mode = 'monthly'
      AND p.is_active = true
      AND s.payment_status = 'pending'
      AND s.status IN ('active', 'scheduled')
      AND s.end_date > public.kivra_today()
      AND p.price = NEW.amount
    FOR UPDATE OF s;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'ORDER_SUBSCRIPTION_NOT_AVAILABLE';
    END IF;

    -- Impedir cobros sobre membresias ya abonadas.
    IF EXISTS (
        SELECT 1
        FROM public.payments
        WHERE subscription_id = NEW.subscription_id
          AND status = 'completed'
    ) THEN
        RAISE EXCEPTION 'ORDER_SUBSCRIPTION_ALREADY_PAID';
    END IF;

    RETURN NEW;
END;
$function$;
