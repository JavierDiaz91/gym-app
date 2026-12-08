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

    -- ==================================================
    -- Audit only transitions to processed
    -- ==================================================

    IF OLD.status = 'processed'
       OR NEW.status IS DISTINCT FROM 'processed'
    THEN
        RETURN NEW;
    END IF;

    -- ==================================================
    -- Validate settlement transition
    -- ==================================================

    IF OLD.status IS DISTINCT FROM 'settling'
       OR NEW.payment_id IS NULL
       OR NEW.processed_at IS NULL
       OR NEW.mp_status IS DISTINCT FROM 'processed'
       OR NEW.mp_status_detail IS DISTINCT FROM 'accredited'
    THEN
        RAISE EXCEPTION 'SAAS_INVALID_SETTLEMENT_TRANSITION';
    END IF;

    -- ==================================================
    -- Retrieve registered payment
    -- ==================================================

    SELECT *
    INTO v_payment
    FROM public.saas_mp_payments
    WHERE id = NEW.payment_id
      AND invoice_id = NEW.invoice_id
      AND gym_id = NEW.gym_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'SAAS_SETTLEMENT_PAYMENT_NOT_FOUND';
    END IF;

    -- ==================================================
    -- Validate financial context
    -- ==================================================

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

    -- ==================================================
    -- Confirm invoice settlement
    -- ==================================================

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

    -- ==================================================
    -- Register financial audit event
    -- ==================================================

    INSERT INTO public.saas_audit_log (
        actor_user_id,
        action,
        entity_type,
        entity_id,
        gym_id,
        details
    )
    VALUES (
        NULL,
        'saas_mp_order_credited',
        'saas_invoice',
        NEW.invoice_id::TEXT,
        NEW.gym_id,
        JSONB_BUILD_OBJECT(
            'order_id', NEW.id,
            'invoice_id', NEW.invoice_id,
            'gym_id', NEW.gym_id,
            'payment_id', NEW.payment_id,
            'mp_order_id', NEW.mp_order_id,
            'mp_payment_id', v_payment.mp_payment_id,
            'seller_id', NEW.mp_seller_id,
            'application_id', NEW.mp_application_id,
            'external_reference', NEW.external_reference,
            'amount', NEW.amount,
            'currency', NEW.currency,
            'payment_method', 'mercadopago',
            'checkout_mode', 'orders',
            'mp_status', NEW.mp_status,
            'mp_status_detail', NEW.mp_status_detail,
            'is_test', NEW.is_test,
            'processed_at', NEW.processed_at
        )
    );

    RETURN NEW;

END;

$function$;

-- ======================================================
-- Install settlement audit trigger
-- ======================================================

CREATE TRIGGER trg_saas_mp_order_settlement_audit
AFTER UPDATE OF status
ON public.saas_mp_orders
FOR EACH ROW
WHEN (
    OLD.status IS DISTINCT FROM NEW.status
    AND NEW.status = 'processed'
)
EXECUTE FUNCTION
    public.audit_kivra_saas_mp_order_settlement();

-- ======================================================
-- Restrict public execution
-- ======================================================

REVOKE ALL ON FUNCTION
    public.audit_kivra_saas_mp_order_settlement()
FROM PUBLIC;

COMMIT;
