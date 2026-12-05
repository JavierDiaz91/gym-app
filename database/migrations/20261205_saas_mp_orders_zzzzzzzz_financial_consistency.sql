-- KIVRA SaaS
-- Deferred financial consistency validation
-- 2026-12-05

BEGIN;

SET LOCAL lock_timeout = '5s';

-- ======================================================
-- Validate final invoice financial consistency
-- ======================================================

CREATE OR REPLACE FUNCTION
    public.validate_kivra_saas_financial_consistency()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$

DECLARE
    v_invoice_id INTEGER;
    v_invoice public.saas_invoices%ROWTYPE;
    v_cash_count INTEGER;
    v_mp_count INTEGER;
    v_transfer_count INTEGER;
    v_payment_count INTEGER;

BEGIN

    -- ==================================================
    -- Resolve invoice identity
    -- ==================================================

    IF TG_TABLE_NAME = 'saas_invoices' THEN
        v_invoice_id := NEW.id;
    ELSE
        v_invoice_id := NEW.invoice_id;
    END IF;

    -- ==================================================
    -- Retrieve final invoice state
    -- ==================================================

    SELECT *
    INTO v_invoice
    FROM public.saas_invoices
    WHERE id = v_invoice_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'SAAS_FINANCIAL_INVOICE_NOT_FOUND';
    END IF;

    -- ==================================================
    -- Count registered financial payments
    -- ==================================================

    SELECT COUNT(*)::INTEGER
    INTO v_cash_count
    FROM public.saas_cash_payments
    WHERE invoice_id = v_invoice_id;

    SELECT COUNT(*)::INTEGER
    INTO v_mp_count
    FROM public.saas_mp_payments
    WHERE invoice_id = v_invoice_id;

    SELECT COUNT(*)::INTEGER
    INTO v_transfer_count
    FROM public.saas_transfer_submissions
    WHERE invoice_id = v_invoice_id
      AND status = 'approved';

    v_payment_count :=
        v_cash_count
        + v_mp_count
        + v_transfer_count;

    -- ==================================================
    -- Prevent multiple financial settlements
    -- ==================================================

    IF v_payment_count > 1 THEN
        RAISE EXCEPTION 'SAAS_FINANCIAL_MULTIPLE_PAYMENTS';
    END IF;

    -- ==================================================
    -- Validate paid invoices
    -- ==================================================

    IF v_invoice.status = 'paid' THEN

        IF v_payment_count <> 1 THEN
            RAISE EXCEPTION 'SAAS_PAID_INVOICE_REQUIRES_ONE_PAYMENT';
        END IF;

        IF v_invoice.paid_at IS NULL
           OR v_invoice.amount <= 0
        THEN
            RAISE EXCEPTION 'SAAS_INVALID_PAID_INVOICE';
        END IF;

    ELSE

        IF v_payment_count <> 0 THEN
            RAISE EXCEPTION 'SAAS_PAYMENT_WITHOUT_PAID_INVOICE';
        END IF;

        IF v_invoice.paid_at IS NOT NULL THEN
            RAISE EXCEPTION 'SAAS_UNEXPECTED_INVOICE_PAID_AT';
        END IF;

    END IF;

    -- ==================================================
    -- Validate cash payment consistency
    -- ==================================================

    IF EXISTS (
        SELECT 1
        FROM public.saas_cash_payments p
        WHERE p.invoice_id = v_invoice_id
          AND (
              p.gym_id IS DISTINCT FROM v_invoice.gym_id
              OR p.amount IS DISTINCT FROM v_invoice.amount
              OR p.currency IS DISTINCT FROM 'ARS'
          )
    ) THEN
        RAISE EXCEPTION 'SAAS_CASH_PAYMENT_INCONSISTENT';
    END IF;

    -- ==================================================
    -- Validate Mercado Pago payment consistency
    -- ==================================================

    IF EXISTS (
        SELECT 1
        FROM public.saas_mp_payments p
        WHERE p.invoice_id = v_invoice_id
          AND (
              p.gym_id IS DISTINCT FROM v_invoice.gym_id
              OR p.amount IS DISTINCT FROM v_invoice.amount
              OR p.currency IS DISTINCT FROM 'ARS'
              OR p.provider_status IS DISTINCT FROM 'approved'
          )
    ) THEN
        RAISE EXCEPTION 'SAAS_MP_PAYMENT_INCONSISTENT';
    END IF;

    -- ==================================================
    -- Prevent incomplete Orders settlements
    -- ==================================================

    IF EXISTS (
        SELECT 1
        FROM public.saas_mp_orders o
        WHERE o.invoice_id = v_invoice_id
          AND o.status = 'settling'
    ) THEN
        RAISE EXCEPTION 'SAAS_INCOMPLETE_ORDER_SETTLEMENT';
    END IF;

    -- ==================================================
    -- Validate processed Orders
    -- ==================================================

    IF EXISTS (
        SELECT 1
        FROM public.saas_mp_orders o
        LEFT JOIN public.saas_mp_payments p
            ON p.id = o.payment_id
           AND p.invoice_id = o.invoice_id
           AND p.gym_id = o.gym_id
        WHERE o.invoice_id = v_invoice_id
          AND o.status = 'processed'
          AND (
              p.id IS NULL
              OR v_invoice.status IS DISTINCT FROM 'paid'
              OR o.amount IS DISTINCT FROM v_invoice.amount
              OR p.amount IS DISTINCT FROM o.amount
              OR p.currency IS DISTINCT FROM o.currency
              OR p.mp_account_id IS DISTINCT FROM o.mp_seller_id
              OR o.mp_status IS DISTINCT FROM 'processed'
              OR o.mp_status_detail IS DISTINCT FROM 'accredited'
          )
    ) THEN
        RAISE EXCEPTION 'SAAS_PROCESSED_ORDER_INCONSISTENT';
    END IF;

    -- ==================================================
    -- Prevent paid invoices with unresolved Orders
    -- ==================================================

    IF v_invoice.status = 'paid'
       AND EXISTS (
           SELECT 1
           FROM public.saas_mp_orders o
           WHERE o.invoice_id = v_invoice_id
             AND o.status IN (
                 'creating',
                 'created',
                 'settling',
                 'requires_review'
             )
       )
    THEN
        RAISE EXCEPTION 'SAAS_PAID_INVOICE_WITH_OPEN_ORDER';
    END IF;

    -- ==================================================
    -- Prevent paid invoices with pending transfers
    -- ==================================================

    IF v_invoice.status = 'paid'
       AND EXISTS (
           SELECT 1
           FROM public.saas_transfer_submissions t
           WHERE t.invoice_id = v_invoice_id
             AND t.status = 'under_review'
       )
    THEN
        RAISE EXCEPTION 'SAAS_PAID_INVOICE_WITH_PENDING_TRANSFER';
    END IF;

    RETURN NEW;

END;

$function$;

-- ======================================================
-- Deferred invoice validation
-- ======================================================

CREATE CONSTRAINT TRIGGER trg_saas_invoice_consistency
AFTER INSERT OR UPDATE
ON public.saas_invoices
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION
    public.validate_kivra_saas_financial_consistency();

-- ======================================================
-- Deferred cash payment validation
-- ======================================================

CREATE CONSTRAINT TRIGGER trg_saas_cash_consistency
AFTER INSERT
ON public.saas_cash_payments
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION
    public.validate_kivra_saas_financial_consistency();

-- ======================================================
-- Deferred Mercado Pago payment validation
-- ======================================================

CREATE CONSTRAINT TRIGGER trg_saas_mp_payment_consistency
AFTER INSERT
ON public.saas_mp_payments
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION
    public.validate_kivra_saas_financial_consistency();

-- ======================================================
-- Deferred bank transfer validation
-- ======================================================

CREATE CONSTRAINT TRIGGER trg_saas_transfer_consistency
AFTER INSERT OR UPDATE
ON public.saas_transfer_submissions
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION
    public.validate_kivra_saas_financial_consistency();

-- ======================================================
-- Deferred Mercado Pago Orders validation
-- ======================================================

CREATE CONSTRAINT TRIGGER trg_saas_mp_order_consistency
AFTER INSERT OR UPDATE
ON public.saas_mp_orders
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION
    public.validate_kivra_saas_financial_consistency();

REVOKE ALL ON FUNCTION
    public.validate_kivra_saas_financial_consistency()
FROM PUBLIC;

COMMIT;