-- KIVRA SaaS
-- Cross-payment financial protection
-- 2026-12-05

BEGIN;

SET LOCAL lock_timeout = '5s';

-- ======================================================
-- Central financial guard
-- ======================================================

CREATE OR REPLACE FUNCTION public.guard_kivra_saas_payment()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$

DECLARE
    v_invoice public.saas_invoices%ROWTYPE;
    v_order public.saas_mp_orders%ROWTYPE;
    v_has_open_order BOOLEAN;

BEGIN

    -- Lock the invoice before checking financial conflicts.

    SELECT *
    INTO v_invoice
    FROM public.saas_invoices
    WHERE id = NEW.invoice_id
      AND gym_id = NEW.gym_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'SAAS_INVOICE_CONTEXT_MISMATCH';
    END IF;

    IF v_invoice.status NOT IN ('pending', 'overdue') THEN
        RAISE EXCEPTION 'SAAS_INVOICE_NOT_PAYABLE';
    END IF;

    IF v_invoice.amount IS NULL
       OR v_invoice.amount <= 0
       OR v_invoice.amount::TEXT IN (
           'NaN',
           'Infinity',
           '-Infinity'
       )
       OR v_invoice.amount <> ROUND(v_invoice.amount, 2)
    THEN
        RAISE EXCEPTION 'SAAS_INVALID_INVOICE_AMOUNT';
    END IF;

    -- Check for previously registered payments.

    IF EXISTS (
        SELECT 1
        FROM public.saas_cash_payments
        WHERE invoice_id = NEW.invoice_id
    ) THEN
        RAISE EXCEPTION 'SAAS_CASH_PAYMENT_EXISTS';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.saas_mp_payments
        WHERE invoice_id = NEW.invoice_id
    ) THEN
        RAISE EXCEPTION 'SAAS_MP_PAYMENT_EXISTS';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.saas_transfer_submissions
        WHERE invoice_id = NEW.invoice_id
          AND status IN ('under_review', 'approved')
    ) THEN
        RAISE EXCEPTION 'SAAS_TRANSFER_EXISTS';
    END IF;

    -- Find any open Mercado Pago order.

    SELECT *
    INTO v_order
    FROM public.saas_mp_orders
    WHERE invoice_id = NEW.invoice_id
      AND status IN (
          'creating',
          'created',
          'settling',
          'requires_review'
      )
    FOR UPDATE;

    v_has_open_order := FOUND;

    -- ==================================================
    -- Mercado Pago Orders reservation
    -- ==================================================

    IF TG_TABLE_NAME = 'saas_mp_orders' THEN

        IF v_has_open_order THEN
            RAISE EXCEPTION 'SAAS_MP_ORDER_ALREADY_OPEN';
        END IF;

        IF NEW.status IS DISTINCT FROM 'creating'
           OR NEW.is_test IS DISTINCT FROM TRUE
           OR NEW.amount IS DISTINCT FROM v_invoice.amount
           OR NEW.currency IS DISTINCT FROM 'ARS'
           OR NEW.payment_id IS NOT NULL
           OR NEW.mp_order_id IS NOT NULL
           OR NEW.creation_attempts IS DISTINCT FROM 0
           OR NEW.creation_lock_id IS NOT NULL
        THEN
            RAISE EXCEPTION 'SAAS_INVALID_ORDER_RESERVATION';
        END IF;

        RETURN NEW;

    END IF;

    -- ==================================================
    -- Cash payments
    -- ==================================================

    IF TG_TABLE_NAME = 'saas_cash_payments' THEN

        IF v_has_open_order THEN
            RAISE EXCEPTION 'SAAS_MP_ORDER_BLOCKS_CASH';
        END IF;

        IF NEW.amount IS DISTINCT FROM v_invoice.amount
           OR NEW.currency IS DISTINCT FROM 'ARS'
        THEN
            RAISE EXCEPTION 'SAAS_CASH_AMOUNT_MISMATCH';
        END IF;

        RETURN NEW;

    END IF;

    -- ==================================================
    -- Bank transfer submissions
    -- ==================================================

    IF TG_TABLE_NAME = 'saas_transfer_submissions' THEN

        IF v_has_open_order THEN
            RAISE EXCEPTION 'SAAS_MP_ORDER_BLOCKS_TRANSFER';
        END IF;

        IF NEW.status IS DISTINCT FROM 'under_review' THEN
            RAISE EXCEPTION 'SAAS_INVALID_TRANSFER_STATUS';
        END IF;

        RETURN NEW;

    END IF;

    -- ==================================================
    -- Mercado Pago payment registration
    -- ==================================================

    IF TG_TABLE_NAME = 'saas_mp_payments' THEN

        IF NEW.amount IS DISTINCT FROM v_invoice.amount
           OR NEW.currency IS DISTINCT FROM 'ARS'
           OR NEW.provider_status IS DISTINCT FROM 'approved'
           OR NEW.mp_payment_id IS NULL
           OR NEW.mp_payment_id !~ '^[0-9]{1,30}$'
           OR NEW.mp_account_id IS NULL
           OR NEW.mp_account_id !~ '^[0-9]{1,50}$'
        THEN
            RAISE EXCEPTION 'SAAS_INVALID_MP_PAYMENT';
        END IF;

        -- Allow Orders settlement only when the payment
        -- matches the order currently being settled.

        IF v_has_open_order THEN

            IF v_order.status IS DISTINCT FROM 'settling'
               OR v_order.gym_id IS DISTINCT FROM NEW.gym_id
               OR v_order.amount IS DISTINCT FROM NEW.amount
               OR v_order.currency IS DISTINCT FROM NEW.currency
               OR v_order.mp_seller_id
                   IS DISTINCT FROM NEW.mp_account_id
               OR v_order.settlement_transaction_id
                   IS DISTINCT FROM NEW.mp_payment_id
            THEN
                RAISE EXCEPTION 'SAAS_MP_SETTLEMENT_CONFLICT';
            END IF;

        END IF;

        RETURN NEW;

    END IF;

    RAISE EXCEPTION 'SAAS_UNSUPPORTED_PAYMENT_TABLE';

END;

$function$;

-- ======================================================
-- Install financial guards
-- ======================================================

CREATE TRIGGER trg_saas_mp_orders_payment_guard
BEFORE INSERT
ON public.saas_mp_orders
FOR EACH ROW
EXECUTE FUNCTION public.guard_kivra_saas_payment();

CREATE TRIGGER trg_saas_cash_payment_guard
BEFORE INSERT
ON public.saas_cash_payments
FOR EACH ROW
EXECUTE FUNCTION public.guard_kivra_saas_payment();

CREATE TRIGGER trg_saas_transfer_payment_guard
BEFORE INSERT
ON public.saas_transfer_submissions
FOR EACH ROW
EXECUTE FUNCTION public.guard_kivra_saas_payment();

CREATE TRIGGER trg_saas_mp_payment_guard
BEFORE INSERT
ON public.saas_mp_payments
FOR EACH ROW
EXECUTE FUNCTION public.guard_kivra_saas_payment();

REVOKE ALL ON FUNCTION
    public.guard_kivra_saas_payment()
FROM PUBLIC;

COMMIT;