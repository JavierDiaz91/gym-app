-- KIVRA SaaS
-- Financial records immutability and deletion protection
-- 2026-12-05

BEGIN;

SET LOCAL lock_timeout = '5s';

-- ======================================================
-- Protect registered financial payments
-- ======================================================

CREATE OR REPLACE FUNCTION
    public.guard_kivra_saas_registered_payment()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$

BEGIN

    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'SAAS_FINANCIAL_PAYMENT_DELETE_FORBIDDEN';
    END IF;

    IF TG_OP = 'UPDATE' THEN

        IF NEW IS DISTINCT FROM OLD THEN
            RAISE EXCEPTION 'SAAS_FINANCIAL_PAYMENT_IMMUTABLE';
        END IF;

        RETURN NEW;

    END IF;

    RAISE EXCEPTION 'SAAS_UNSUPPORTED_FINANCIAL_OPERATION';

END;

$function$;

-- ======================================================
-- Protect financial history against deletion
-- ======================================================

CREATE OR REPLACE FUNCTION
    public.guard_kivra_saas_financial_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$

BEGIN

    RAISE EXCEPTION
        'SAAS_FINANCIAL_RECORD_DELETE_FORBIDDEN: %',
        TG_TABLE_NAME;

END;

$function$;

-- ======================================================
-- Mercado Pago payments
-- ======================================================

CREATE TRIGGER trg_saas_mp_payments_immutable
BEFORE UPDATE OR DELETE
ON public.saas_mp_payments
FOR EACH ROW
EXECUTE FUNCTION
    public.guard_kivra_saas_registered_payment();

-- ======================================================
-- Cash payments
-- ======================================================

CREATE TRIGGER trg_saas_cash_payments_immutable
BEFORE UPDATE OR DELETE
ON public.saas_cash_payments
FOR EACH ROW
EXECUTE FUNCTION
    public.guard_kivra_saas_registered_payment();

-- ======================================================
-- Preserve Mercado Pago Orders
-- ======================================================

CREATE TRIGGER trg_saas_mp_orders_delete_guard
BEFORE DELETE
ON public.saas_mp_orders
FOR EACH ROW
EXECUTE FUNCTION
    public.guard_kivra_saas_financial_delete();

-- ======================================================
-- Preserve invoices
-- ======================================================

CREATE TRIGGER trg_saas_invoices_delete_guard
BEFORE DELETE
ON public.saas_invoices
FOR EACH ROW
EXECUTE FUNCTION
    public.guard_kivra_saas_financial_delete();

-- ======================================================
-- Preserve transfer history
-- ======================================================

CREATE TRIGGER trg_saas_transfer_delete_guard
BEFORE DELETE
ON public.saas_transfer_submissions
FOR EACH ROW
EXECUTE FUNCTION
    public.guard_kivra_saas_financial_delete();

-- ======================================================
-- Preserve financial incidents
-- ======================================================

CREATE TRIGGER trg_saas_mp_incidents_delete_guard
BEFORE DELETE
ON public.saas_mp_payment_incidents
FOR EACH ROW
EXECUTE FUNCTION
    public.guard_kivra_saas_financial_delete();

-- ======================================================
-- Restrict public execution
-- ======================================================

REVOKE ALL ON FUNCTION
    public.guard_kivra_saas_registered_payment()
FROM PUBLIC;

REVOKE ALL ON FUNCTION
    public.guard_kivra_saas_financial_delete()
FROM PUBLIC;

COMMIT;