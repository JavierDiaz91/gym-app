
BEGIN;

CREATE OR REPLACE FUNCTION public.guard_mp_oauth_generation_change()
RETURNS trigger
LANGUAGE plpgsql
VOLATILE
SET search_path TO 'pg_catalog', 'public'
AS $function$
BEGIN
    -- No intervenir cuando la generacion permanece igual.
    IF NEW.mp_oauth_generation
        IS NOT DISTINCT FROM OLD.mp_oauth_generation
    THEN
        RETURN NEW;
    END IF;

    -- Impedir cambios de autorizacion mientras exista
    -- una preferencia pendiente o de resultado incierto.
    IF EXISTS (
        SELECT 1
        FROM public.mercadopago_preference_operations AS p
        WHERE p.gym_id = OLD.id
          AND p.status IN (
              'creating',
              'requires_review'
          )
    ) THEN
        RAISE EXCEPTION USING
            ERRCODE = 'P0001',
            MESSAGE = 'MP_PENDING_PREFERENCES',
            DETAIL = 'Mercado Pago authorization cannot change while preference operations are pending.';
    END IF;

    RETURN NEW;
END;
$function$;

REVOKE EXECUTE
ON FUNCTION public.guard_mp_oauth_generation_change()
FROM PUBLIC;

GRANT EXECUTE
ON FUNCTION public.guard_mp_oauth_generation_change()
TO neondb_owner;

CREATE TRIGGER trg_guard_mp_oauth_generation_change
BEFORE UPDATE OF mp_oauth_generation
ON public.gyms
FOR EACH ROW
WHEN (
    OLD.mp_oauth_generation
    IS DISTINCT FROM NEW.mp_oauth_generation
)
EXECUTE FUNCTION public.guard_mp_oauth_generation_change();

COMMIT;
