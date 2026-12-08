-- KIVRA SaaS
-- Mercado Pago Orders - Transactional reservation
-- 2026-12-05

BEGIN;

SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.reserve_kivra_saas_mp_order(
    p_invoice_id INTEGER,
    p_gym_id INTEGER,
    p_user_id INTEGER,
    p_mp_seller_id TEXT,
    p_mp_application_id TEXT,
    p_is_test BOOLEAN
)
RETURNS public.saas_mp_orders
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$

DECLARE
    v_invoice public.saas_invoices%ROWTYPE;
    v_order public.saas_mp_orders%ROWTYPE;
    v_order_id UUID;

BEGIN

    -- 1. Validate input parameters.

    IF p_invoice_id IS NULL OR p_invoice_id <= 0
       OR p_gym_id IS NULL OR p_gym_id <= 0
       OR p_user_id IS NULL OR p_user_id <= 0
       OR p_mp_seller_id IS NULL
       OR p_mp_seller_id !~ '^[0-9]{1,50}$'
       OR p_mp_application_id IS NULL
       OR p_mp_application_id !~ '^[0-9]{1,50}$'
       OR p_is_test IS DISTINCT FROM TRUE
    THEN
        RAISE EXCEPTION 'INVALID_SAAS_ORDER_PARAMETERS';
    END IF;

    -- 2. Validate administrator and tenant.

    IF NOT EXISTS (
        SELECT 1
        FROM public.users
        WHERE id = p_user_id
          AND gym_id = p_gym_id
          AND role = 'admin'
    ) THEN
        RAISE EXCEPTION 'SAAS_ORDER_UNAUTHORIZED';
    END IF;

    -- 3. Validate payment configuration.

    IF NOT EXISTS (
        SELECT 1
        FROM public.saas_settings
        WHERE id = 1
          AND mp_payments_enabled = TRUE
    ) THEN
        RAISE EXCEPTION 'SAAS_MP_DISABLED';
    END IF;

    -- 4. Lock the invoice.

    SELECT *
    INTO v_invoice
    FROM public.saas_invoices
    WHERE id = p_invoice_id
      AND gym_id = p_gym_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'SAAS_INVOICE_NOT_FOUND';
    END IF;

    -- 5. Validate invoice status and amount.

    IF v_invoice.status NOT IN (
        'pending',
        'overdue'
    ) THEN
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
        RAISE EXCEPTION 'INVALID_SAAS_INVOICE_AMOUNT';
    END IF;

    -- 6. Prevent duplicate payment registration.

    IF EXISTS (
        SELECT 1
        FROM public.saas_mp_payments
        WHERE invoice_id = p_invoice_id
    ) OR EXISTS (
        SELECT 1
        FROM public.saas_cash_payments
        WHERE invoice_id = p_invoice_id
    ) THEN
        RAISE EXCEPTION 'SAAS_INVOICE_ALREADY_PAID';
    END IF;

    -- 7. Prevent conflicts with bank transfers.

    IF EXISTS (
        SELECT 1
        FROM public.saas_transfer_submissions
        WHERE invoice_id = p_invoice_id
          AND status IN (
              'under_review',
              'approved'
          )
    ) THEN
        RAISE EXCEPTION 'SAAS_TRANSFER_ALREADY_EXISTS';
    END IF;

    -- 8. Recover an existing open order.

    SELECT *
    INTO v_order
    FROM public.saas_mp_orders
    WHERE invoice_id = p_invoice_id
      AND gym_id = p_gym_id
      AND status IN (
          'creating',
          'created',
          'settling',
          'requires_review'
      )
    FOR UPDATE;

    IF FOUND THEN

        IF v_order.mp_seller_id
               IS DISTINCT FROM p_mp_seller_id
           OR v_order.mp_application_id
               IS DISTINCT FROM p_mp_application_id
           OR v_order.is_test
               IS DISTINCT FROM p_is_test
           OR v_order.amount
               IS DISTINCT FROM v_invoice.amount
           OR v_order.currency
               IS DISTINCT FROM 'ARS'
        THEN
            RAISE EXCEPTION 'SAAS_ORDER_CONTEXT_MISMATCH';
        END IF;

        RETURN v_order;

    END IF;

    -- 9. Prevent inconsistent processed orders.

    IF EXISTS (
        SELECT 1
        FROM public.saas_mp_orders
        WHERE invoice_id = p_invoice_id
          AND status = 'processed'
    ) THEN
        RAISE EXCEPTION 'SAAS_ORDER_ALREADY_PROCESSED';
    END IF;

    -- 10. Reserve a new order.

    v_order_id := gen_random_uuid();

    INSERT INTO public.saas_mp_orders (
        id,
        invoice_id,
        gym_id,
        mp_seller_id,
        mp_application_id,
        external_reference,
        is_test,
        amount,
        currency,
        status
    )
    VALUES (
        v_order_id,
        v_invoice.id,
        v_invoice.gym_id,
        p_mp_seller_id,
        p_mp_application_id,
        'kivra_saas_order_' || v_order_id::TEXT,
        p_is_test,
        v_invoice.amount,
        'ARS',
        'creating'
    )
    RETURNING *
    INTO v_order;

    -- 11. Register audit event.

    INSERT INTO public.saas_audit_log (
        actor_user_id,
        action,
        entity_type,
        entity_id,
        gym_id,
        details
    )
    VALUES (
        p_user_id,
        'saas_mp_order_reserved',
        'saas_invoice',
        v_invoice.id::TEXT,
        v_invoice.gym_id,
        jsonb_build_object(
            'order_id', v_order.id,
            'invoice_id', v_invoice.id,
            'amount', v_invoice.amount,
            'currency', 'ARS',
            'is_test', p_is_test
        )
    );

    RETURN v_order;

END;

$function$;

REVOKE ALL ON FUNCTION
    public.reserve_kivra_saas_mp_order(
        INTEGER,
        INTEGER,
        INTEGER,
        TEXT,
        TEXT,
        BOOLEAN
    )
FROM PUBLIC;

COMMIT;