-- KIVRA SaaS
-- Invoice financial integrity and state protection
-- 2026-12-05

BEGIN;

SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION
    public.guard_kivra_saas_invoice_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$

DECLARE
    v_has_open_order BOOLEAN;
    v_has_transfer BOOLEAN;
    v_payment_count INTEGER;

BEGIN

    -- ==================================================
    -- Protect invoice identity
    -- ==================================================

    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.gym_id IS DISTINCT FROM OLD.gym_id
       OR NEW.created_at IS DISTINCT FROM OLD.created_at
    THEN
        RAISE EXCEPTION 'SAAS_INVOICE_IDENTITY_IMMUTABLE';
    END IF;

    -- ==================================================
    -- Protect paid invoices
    -- ==================================================

    IF OLD.status = 'paid' THEN

        IF NEW IS DISTINCT FROM OLD THEN
            RAISE EXCEPTION 'SAAS_PAID_INVOICE_IMMUTABLE';
        END IF;

        RETURN NEW;

    END IF;

    -- ==================================================
    -- Protect cancelled invoices
    -- ==================================================

    IF OLD.status = 'cancelled' THEN

        IF NEW IS DISTINCT FROM OLD THEN
            RAISE EXCEPTION 'SAAS_CANCELLED_INVOICE_IMMUTABLE';
        END IF;

        RETURN NEW;

    END IF;

    -- ==================================================
    -- Validate amount
    -- ==================================================

    IF NEW.amount IS NULL
       OR NEW.amount < 0
       OR NEW.amount::TEXT IN (
           'NaN',
           'Infinity',
           '-Infinity'
       )
       OR NEW.amount <> ROUND(NEW.amount, 2)
    THEN
        RAISE EXCEPTION 'SAAS_INVALID_INVOICE_AMOUNT';
    END IF;

    -- ==================================================
    -- Detect open Mercado Pago orders
    -- ==================================================

    SELECT EXISTS (
        SELECT 1
        FROM public.saas_mp_orders
        WHERE invoice_id = OLD.id
          AND gym_id = OLD.gym_id
          AND status IN (
              'creating',
              'created',
              'settling',
              'requires_review'
          )
    )
    INTO v_has_open_order;

    -- ==================================================
    -- Detect active transfers
    -- ==================================================

    SELECT EXISTS (
        SELECT 1
        FROM public.saas_transfer_submissions
        WHERE invoice_id = OLD.id
          AND gym_id = OLD.gym_id
          AND status IN (
              'under_review',
              'approved'
          )
    )
    INTO v_has_transfer;

    -- ==================================================
    -- Count registered payments
    -- ==================================================

    SELECT (
        (
            SELECT COUNT(*)
            FROM public.saas_cash_payments
            WHERE invoice_id = OLD.id
              AND gym_id = OLD.gym_id
        )
        +
        (
            SELECT COUNT(*)
            FROM public.saas_mp_payments
            WHERE invoice_id = OLD.id
              AND gym_id = OLD.gym_id
        )
        +
        (
            SELECT COUNT(*)
            FROM public.saas_transfer_submissions
            WHERE invoice_id = OLD.id
              AND gym_id = OLD.gym_id
              AND status = 'approved'
        )
    )::INTEGER
    INTO v_payment_count;

    -- ==================================================
    -- Protect committed financial context
    -- ==================================================

    IF v_has_open_order
       OR v_has_transfer
       OR v_payment_count > 0
    THEN

        IF NEW.amount IS DISTINCT FROM OLD.amount
           OR NEW.subscription_id
               IS DISTINCT FROM OLD.subscription_id
           OR NEW.period_start
               IS DISTINCT FROM OLD.period_start
           OR NEW.period_end
               IS DISTINCT FROM OLD.period_end
           OR NEW.due_date
               IS DISTINCT FROM OLD.due_date
           OR NEW.external_reference
               IS DISTINCT FROM OLD.external_reference
        THEN
            RAISE EXCEPTION 'SAAS_INVOICE_FINANCIAL_CONTEXT_LOCKED';
        END IF;

    END IF;

    -- ==================================================
    -- Prevent cancellation with financial activity
    -- ==================================================

    IF NEW.status = 'cancelled' THEN

        IF v_has_open_order
           OR v_has_transfer
           OR v_payment_count > 0
        THEN
            RAISE EXCEPTION 'SAAS_INVOICE_CANCELLATION_FORBIDDEN';
        END IF;

    END IF;

    -- ==================================================
    -- Validate paid invoice timestamp
    -- ==================================================

    IF NEW.status = 'paid' THEN

        IF NEW.paid_at IS NULL THEN
            RAISE EXCEPTION 'SAAS_INVOICE_PAID_AT_REQUIRED';
        END IF;

        IF NEW.amount <= 0 THEN
            RAISE EXCEPTION 'SAAS_INVALID_SETTLEMENT_AMOUNT';
        END IF;

        IF v_payment_count > 1 THEN
            RAISE EXCEPTION 'SAAS_INVOICE_MULTIPLE_PAYMENTS';
        END IF;

        -- Existing transfer approval updates the invoice
        -- before marking the transfer as approved.
        -- Final consistency will be checked separately.

        IF v_payment_count = 0
           AND NOT v_has_transfer
        THEN
            RAISE EXCEPTION 'SAAS_INVOICE_PAYMENT_REQUIRED';
        END IF;

    ELSE

        IF NEW.paid_at IS NOT NULL THEN
            RAISE EXCEPTION 'SAAS_INVOICE_UNEXPECTED_PAID_AT';
        END IF;

    END IF;

    RETURN NEW;

END;

$function$;

CREATE TRIGGER trg_saas_invoices_update_guard
BEFORE UPDATE
ON public.saas_invoices
FOR EACH ROW
EXECUTE FUNCTION
    public.guard_kivra_saas_invoice_update();

REVOKE ALL ON FUNCTION
    public.guard_kivra_saas_invoice_update()
FROM PUBLIC;

COMMIT;