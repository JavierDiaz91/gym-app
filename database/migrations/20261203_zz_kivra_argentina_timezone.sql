BEGIN;

-- ============================================================
-- KIVRA SaaS
-- Centralizacion del calendario argentino
-- Fecha: 2026-12-03
-- ============================================================

CREATE OR REPLACE FUNCTION public.kivra_today()
RETURNS date
LANGUAGE sql
STABLE
SET search_path TO pg_catalog
AS $$
    SELECT (
        NOW() AT TIME ZONE 'America/Argentina/Buenos_Aires'
    )::date;
$$;

-- ============================================================
-- 1. Valores predeterminados
-- ============================================================

ALTER TABLE public.members
    ALTER COLUMN join_date
    SET DEFAULT public.kivra_today();

ALTER TABLE public.attendance
    ALTER COLUMN created_at
    SET DEFAULT (NOW() AT TIME ZONE 'UTC');

ALTER TABLE public.payments
    ALTER COLUMN created_at
    SET DEFAULT (NOW() AT TIME ZONE 'UTC'),
    ALTER COLUMN payment_date
    SET DEFAULT (NOW() AT TIME ZONE 'UTC');

-- ============================================================
-- 2. Actualizar funciones existentes
-- ============================================================

DO $migration$
DECLARE
    r RECORD;
    v_oid oid;
    v_count integer;
    v_occurrences integer;
    v_definition text;
BEGIN
    FOR r IN
        SELECT *
        FROM (
            VALUES
                ('book_gym_class', 1),
                ('create_gym_member_admin', 3),
                ('guard_mp_order_creation', 1),
                ('kivra_generate_monthly_invoice_pilot', 1),
                ('prepare_gym_membership_checkout', 2),
                ('record_flexible_gym_pass_payment_draft', 3),
                ('record_gym_membership_payment', 1),
                ('record_gym_membership_payment_v2', 3),
                ('register_gym_checkin_v2', 2),
                ('register_gym_member', 1),
                ('renew_due_saas_subscriptions', 1),
                ('renew_gym_membership', 7),
                ('resolve_member_plan_request', 1),
                ('sync_gym_membership_statuses', 3)
        ) AS functions(function_name, expected_occurrences)
    LOOP

        SELECT COUNT(*)
        INTO v_count
        FROM pg_proc p
        JOIN pg_namespace n
            ON n.oid = p.pronamespace
        WHERE n.nspname = 'public'
          AND p.proname = r.function_name
          AND p.prokind = 'f';

        IF v_count <> 1 THEN
            RAISE EXCEPTION
                'Funcion inexistente o ambigua: %',
                r.function_name;
        END IF;

        SELECT p.oid, pg_get_functiondef(p.oid)
        INTO v_oid, v_definition
        FROM pg_proc p
        JOIN pg_namespace n
            ON n.oid = p.pronamespace
        WHERE n.nspname = 'public'
          AND p.proname = r.function_name
          AND p.prokind = 'f';

        SELECT COUNT(*)
        INTO v_occurrences
        FROM regexp_matches(
            v_definition,
            '\mCURRENT_DATE\M',
            'gi'
        );

        IF v_occurrences <> r.expected_occurrences THEN
            RAISE EXCEPTION
                'Definicion inesperada en %: esperadas %, encontradas %',
                r.function_name,
                r.expected_occurrences,
                v_occurrences;
        END IF;

        v_definition := regexp_replace(
            v_definition,
            '\mCURRENT_DATE\M',
            'public.kivra_today()',
            'gi'
        );

        -- Fecha de alta del socio.
        IF r.function_name = 'register_gym_member' THEN

            IF v_definition !~*
                '''active''\s*,\s*now\(\)'
            THEN
                RAISE EXCEPTION
                    'No se encontro la fecha de alta esperada';
            END IF;

            v_definition := regexp_replace(
                v_definition,
                '''active''\s*,\s*now\(\)',
                '''active'', public.kivra_today()',
                'gi'
            );

        END IF;

        -- Calendario argentino para el prorrateo SaaS.
        IF r.function_name =
            'kivra_generate_monthly_invoice_pilot'
        THEN

            IF strpos(
                v_definition,
                'v_sub.started_at::date'
            ) = 0 THEN
                RAISE EXCEPTION
                    'No se encontro el calculo de prorrateo esperado';
            END IF;

            v_definition := replace(
                v_definition,
                'v_sub.started_at::date',
                '(v_sub.started_at AT TIME ZONE '
                || '''America/Argentina/Buenos_Aires'')::date'
            );

            v_definition := regexp_replace(
                v_definition,
                'date_trunc\(''month'',\s*v_sub\.started_at\)',
                'date_trunc(''month'', v_sub.started_at AT TIME ZONE '
                || '''America/Argentina/Buenos_Aires'')',
                'gi'
            );

        END IF;

        EXECUTE v_definition;

        RAISE NOTICE
            'Funcion actualizada: %',
            r.function_name;

    END LOOP;
END;
$migration$;

-- ============================================================
-- 3. Garantizar UTC dentro de funciones que escriben
--    o interpretan timestamps sin zona horaria.
-- ============================================================

ALTER FUNCTION public.register_gym_checkin_v2(
    bigint, text
)
SET TimeZone TO 'UTC';

ALTER FUNCTION public.record_gym_membership_payment(
    integer, integer, integer, text, text, text
)
SET TimeZone TO 'UTC';

ALTER FUNCTION public.record_gym_membership_payment_v2(
    integer, integer, integer, text, text, text,
    numeric, integer
)
SET TimeZone TO 'UTC';

ALTER FUNCTION public.record_flexible_gym_pass_payment_draft(
    integer, integer, integer, text, text, numeric, text
)
SET TimeZone TO 'UTC';

ALTER FUNCTION public.renew_gym_membership(
    integer, integer, integer, text, numeric
)
SET TimeZone TO 'UTC';

ALTER FUNCTION public.sync_gym_membership_statuses()
SET TimeZone TO 'UTC';

COMMIT;