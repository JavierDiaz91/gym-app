-- KIVRA SaaS
-- Transactional Orders settlement audit
-- 2026-12-05

BEGIN;

SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.audit_kivra_saas_mp_order_settlement()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$

DECLARE
    v_payment public.saas_mp_payments%ROWTYPE;

BEGIN

    -- Only audit a transition to processed.

    IF OLD.status = 'processed'
       OR NEW.status IS DISTINCT FROM 'processed'
    THEN
        RETURN NEW;
    END IF;

    -- Validate the expected settlement transition.

    IF OLD.status IS DISTINCT FROM 'settling'
       OR NEW.payment_id IS NULL
       OR NEW.processed_at IS NULL
       OR NEW.mp_status IS DISTINCT FROM 'processed'
       OR NEW.mp_status_detail IS DISTINCT FROM 'accredited'
    THEN
        RAISE EXCEPTION 'SAAS_INVALID_SETTLEMENT_TRANSITION';
    END IF;

    -- Retrieve and validate the registered payment.

    SELECT *
    INTO v_payment
    FROM public.saas_mp_payments
    WHERE id = NEW.payment_id
      AND invoice_id = NEW.invoice_id
      AND gym_id = NEW.gym_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'SAAS_SETTLEMENT_PAYMENT_NOT_FOUND';
    END IF;

    IF v_payment.amount IS DISTINCT FROM NEW.amount
       OR v_payment.currency IS DISTINCT FROM NEW.currency
       OR v_payment.mp_account_id
           IS DISTINCT FROM NEW.mp_seller_id
       OR v_payment.mp_payment_id
           IS DISTINCT FROM OLD.settlement_transaction_id
       OR v_payment.provider_status
           IS DISTINCT FROM 'approved'
    THEN
        RAISE EXCEPTION 'SAAS_SETTLEMENT_PAYMENT_MISMATCH';
    END IF;

    -- Confirm that the invoice was credited.

    IF NOT EXISTS (
        SELECT 1
        FROM public.saas_invoices
        WHERE id = NEW.invoice_id
          AND gym_id = NEW.gym_id
          AND status = 'paid'
          AND amount = NEW.amount
          AND paid_at IS NOT NULL
    ) THEN
        RAISE EXCEPTION 'SAAS_SETTLEMENT_INVOICE_NOT_PAID';
    END IF;

    -- The audit INSERT will be added after confirming
    -- the existing audit table structure.

    RETURN NEW;

END;

$function$;

REVOKE ALL ON FUNCTION
    public.audit_kivra_saas_mp_order_settlement()
FROM PUBLIC;

COMMIT;