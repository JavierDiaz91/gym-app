-- KIVRA SaaS
-- Orders identity and state transition protection
-- 2026-12-05

BEGIN;

SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.guard_kivra_saas_mp_order_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$

BEGIN

    -- ==================================================
    -- Protect immutable financial identity
    -- ==================================================

    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.invoice_id IS DISTINCT FROM OLD.invoice_id
       OR NEW.gym_id IS DISTINCT FROM OLD.gym_id
       OR NEW.amount IS DISTINCT FROM OLD.amount
       OR NEW.currency IS DISTINCT FROM OLD.currency
       OR NEW.is_test IS DISTINCT FROM OLD.is_test
       OR NEW.mp_seller_id IS DISTINCT FROM OLD.mp_seller_id
       OR NEW.mp_application_id
           IS DISTINCT FROM OLD.mp_application_id
       OR NEW.external_reference
           IS DISTINCT FROM OLD.external_reference
       OR NEW.idempotency_key
           IS DISTINCT FROM OLD.idempotency_key
       OR NEW.created_at IS DISTINCT FROM OLD.created_at
    THEN
        RAISE EXCEPTION 'SAAS_MP_IMMUTABLE_ORDER_CONTEXT';
    END IF;

    -- ==================================================
    -- Protect remote order identity
    -- ==================================================

    IF OLD.mp_order_id IS NOT NULL
       AND NEW.mp_order_id
           IS DISTINCT FROM OLD.mp_order_id
    THEN
        RAISE EXCEPTION 'SAAS_MP_IMMUTABLE_REMOTE_ORDER';
    END IF;

    IF NEW.mp_order_id IS NOT NULL
       AND NEW.mp_order_id !~ '^ORDTST[A-Z0-9]{1,94}$'
    THEN
        RAISE EXCEPTION 'SAAS_MP_INVALID_TEST_ORDER';
    END IF;

    -- ==================================================
    -- Protect original request payload
    -- ==================================================

    IF OLD.request_payload IS NOT NULL
       AND NEW.request_payload
           IS DISTINCT FROM OLD.request_payload
    THEN
        RAISE EXCEPTION 'SAAS_MP_IMMUTABLE_REQUEST_PAYLOAD';
    END IF;

    -- ==================================================
    -- Protect registered checkout URL
    -- ==================================================

    IF OLD.checkout_url IS NOT NULL
       AND NEW.checkout_url
           IS DISTINCT FROM OLD.checkout_url
    THEN
        RAISE EXCEPTION 'SAAS_MP_IMMUTABLE_CHECKOUT_URL';
    END IF;

    -- ==================================================
    -- Protect attempt counters
    -- ==================================================

    IF NEW.creation_attempts < OLD.creation_attempts
       OR NEW.creation_attempts > 1
       OR NEW.reconciliation_attempts
           < OLD.reconciliation_attempts
    THEN
        RAISE EXCEPTION 'SAAS_MP_INVALID_ATTEMPT_COUNTER';
    END IF;

    -- ==================================================
    -- Protect completed orders
    -- ==================================================

    IF OLD.status = 'processed' THEN

        IF NEW IS DISTINCT FROM OLD THEN
            RAISE EXCEPTION 'SAAS_MP_PROCESSED_ORDER_IMMUTABLE';
        END IF;

        RETURN NEW;

    END IF;

    -- ==================================================
    -- Validate local state transitions
    -- ==================================================

    IF NEW.status IS DISTINCT FROM OLD.status THEN

        IF NOT (
            (
                OLD.status = 'creating'
                AND NEW.status IN (
                    'created',
                    'requires_review'
                )
            )
            OR
            (
                OLD.status = 'created'
                AND NEW.status IN (
                    'settling',
                    'requires_review'
                )
            )
            OR
            (
                OLD.status = 'requires_review'
                AND NEW.status IN (
                    'created',
                    'settling'
                )
            )
            OR
            (
                OLD.status = 'settling'
                AND NEW.status = 'processed'
            )
        ) THEN
            RAISE EXCEPTION 'SAAS_MP_INVALID_STATE_TRANSITION';
        END IF;

    END IF;

    -- ==================================================
    -- Validate settlement state
    -- ==================================================

    IF NEW.status = 'settling' THEN

        IF NEW.mp_order_id IS NULL
           OR NEW.settlement_transaction_id IS NULL
           OR NEW.mp_status IS DISTINCT FROM 'processed'
           OR NEW.mp_status_detail
               IS DISTINCT FROM 'accredited'
           OR NEW.payment_id IS NOT NULL
        THEN
            RAISE EXCEPTION 'SAAS_MP_INVALID_SETTLEMENT_CONTEXT';
        END IF;

        IF OLD.status = 'settling'
           AND NEW.settlement_transaction_id
               IS DISTINCT FROM OLD.settlement_transaction_id
        THEN
            RAISE EXCEPTION 'SAAS_MP_SETTLEMENT_ID_IMMUTABLE';
        END IF;

    END IF;

    -- ==================================================
    -- Validate processed state
    -- ==================================================

    IF NEW.status = 'processed' THEN

        IF OLD.status IS DISTINCT FROM 'settling'
           OR NEW.payment_id IS NULL
           OR NEW.processed_at IS NULL
           OR NEW.settlement_transaction_id IS NOT NULL
           OR NEW.creation_lock_id IS NOT NULL
           OR NEW.creation_lock_until IS NOT NULL
        THEN
            RAISE EXCEPTION 'SAAS_MP_INVALID_PROCESSED_STATE';
        END IF;

    END IF;

    RETURN NEW;

END;

$function$;

CREATE TRIGGER trg_saas_mp_orders_update_guard
BEFORE UPDATE
ON public.saas_mp_orders
FOR EACH ROW
EXECUTE FUNCTION
    public.guard_kivra_saas_mp_order_update();

REVOKE ALL ON FUNCTION
    public.guard_kivra_saas_mp_order_update()
FROM PUBLIC;

COMMIT;