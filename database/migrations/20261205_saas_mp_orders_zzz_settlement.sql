-- KIVRA SaaS
-- Secure transactional Mercado Pago Orders settlement
-- 2026-12-05

BEGIN;

SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.settle_kivra_saas_mp_order(
    p_mp_order_id TEXT,
    p_mp_seller_id TEXT,
    p_mp_application_id TEXT,
    p_external_reference TEXT,
    p_mp_payment_id TEXT,
    p_amount NUMERIC,
    p_currency TEXT,
    p_mp_status TEXT,
    p_mp_status_detail TEXT
)
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$

DECLARE
    v_order public.saas_mp_orders%ROWTYPE;
    v_invoice public.saas_invoices%ROWTYPE;
    v_payment public.saas_mp_payments%ROWTYPE;
    v_invoice_id INTEGER;
    v_gym_id INTEGER;
    v_payment_id BIGINT;

BEGIN

    -- ==================================================
    -- Validate provider identity
    -- ==================================================

    IF p_mp_order_id IS NULL
       OR p_mp_order_id !~ '^ORDTST[A-Z0-9]{1,94}$'
    THEN
        RAISE EXCEPTION 'SAAS_INVALID_MP_ORDER_ID';
    END IF;

    IF p_mp_payment_id IS NULL
       OR p_mp_payment_id !~ '^[0-9]{1,30}$'
    THEN
        RAISE EXCEPTION 'SAAS_INVALID_MP_PAYMENT_ID';
    END IF;

    IF p_mp_seller_id IS DISTINCT FROM '3437324738'
       OR p_mp_application_id
          IS DISTINCT FROM '1092316834584192'
    THEN
        RAISE EXCEPTION 'SAAS_MP_TEST_CONTEXT_MISMATCH';
    END IF;

    IF p_external_reference IS NULL
       OR CHAR_LENGTH(BTRIM(p_external_reference))
          NOT BETWEEN 1 AND 150
    THEN
        RAISE EXCEPTION 'SAAS_INVALID_MP_REFERENCE';
    END IF;

    -- ==================================================
    -- Validate financial data
    -- ==================================================

    IF p_amount IS NULL
       OR p_amount <= 0
       OR p_amount::TEXT IN (
           'NaN',
           'Infinity',
           '-Infinity'
       )
       OR p_amount <> ROUND(p_amount, 2)
    THEN
        RAISE EXCEPTION 'SAAS_INVALID_MP_AMOUNT';
    END IF;

    IF p_currency IS DISTINCT FROM 'ARS' THEN
        RAISE EXCEPTION 'SAAS_INVALID_MP_CURRENCY';
    END IF;

    IF p_mp_status IS DISTINCT FROM 'processed'
       OR p_mp_status_detail IS DISTINCT FROM 'accredited'
    THEN
        RAISE EXCEPTION 'SAAS_MP_ORDER_NOT_ACCREDITED';
    END IF;

    -- ==================================================
    -- Locate order context
    -- ==================================================

    SELECT invoice_id, gym_id
    INTO v_invoice_id, v_gym_id
    FROM public.saas_mp_orders
    WHERE mp_order_id = p_mp_order_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'SAAS_MP_ORDER_NOT_FOUND';
    END IF;

    -- ==================================================
    -- Lock invoice first
    -- ==================================================

    SELECT *
    INTO v_invoice
    FROM public.saas_invoices
    WHERE id = v_invoice_id
      AND gym_id = v_gym_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'SAAS_INVOICE_NOT_FOUND';
    END IF;

    -- ==================================================
    -- Lock order second
    -- ==================================================

    SELECT *
    INTO v_order
    FROM public.saas_mp_orders
    WHERE mp_order_id = p_mp_order_id
      AND invoice_id = v_invoice_id
      AND gym_id = v_gym_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'SAAS_MP_ORDER_NOT_FOUND';
    END IF;

    -- ==================================================
    -- Validate local and remote context
    -- ==================================================

    IF v_order.is_test IS DISTINCT FROM TRUE
       OR v_order.mp_seller_id
          IS DISTINCT FROM p_mp_seller_id
       OR v_order.mp_application_id
          IS DISTINCT FROM p_mp_application_id
       OR v_order.external_reference
          IS DISTINCT FROM p_external_reference
       OR v_order.amount IS DISTINCT FROM p_amount
       OR v_order.currency IS DISTINCT FROM p_currency
       OR v_invoice.amount IS DISTINCT FROM p_amount
    THEN
        RAISE EXCEPTION 'SAAS_MP_ORDER_CONTEXT_MISMATCH';
    END IF;

    -- ==================================================
    -- Idempotent settlement
    -- ==================================================

    IF v_order.status = 'processed' THEN

        SELECT *
        INTO v_payment
        FROM public.saas_mp_payments
        WHERE id = v_order.payment_id
          AND invoice_id = v_invoice_id
          AND gym_id = v_gym_id;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'SAAS_MP_PAYMENT_NOT_FOUND';
        END IF;

        IF v_payment.mp_payment_id
              IS DISTINCT FROM p_mp_payment_id
           OR v_payment.mp_account_id
              IS DISTINCT FROM p_mp_seller_id
           OR v_payment.amount IS DISTINCT FROM p_amount
           OR v_payment.currency IS DISTINCT FROM p_currency
           OR v_payment.provider_status
              IS DISTINCT FROM 'approved'
           OR v_invoice.status IS DISTINCT FROM 'paid'
        THEN
            RAISE EXCEPTION 'SAAS_MP_IDEMPOTENCY_CONFLICT';
        END IF;

        RETURN v_payment.id;

    END IF;

    -- ==================================================
    -- Validate payable state
    -- ==================================================

    IF v_order.status NOT IN (
        'created',
        'requires_review'
    ) THEN
        RAISE EXCEPTION 'SAAS_MP_INVALID_SETTLEMENT_STATE';
    END IF;

    IF v_order.payment_id IS NOT NULL THEN
        RAISE EXCEPTION 'SAAS_MP_ORDER_PAYMENT_EXISTS';
    END IF;

    IF v_invoice.status NOT IN (
        'pending',
        'overdue'
    ) THEN
        RAISE EXCEPTION 'SAAS_INVOICE_NOT_PAYABLE';
    END IF;

    -- ==================================================
    -- Check conflicting payment methods
    -- ==================================================

    IF EXISTS (
        SELECT 1
        FROM public.saas_cash_payments
        WHERE invoice_id = v_invoice_id
    ) THEN
        RAISE EXCEPTION 'SAAS_CASH_PAYMENT_EXISTS';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.saas_transfer_submissions
        WHERE invoice_id = v_invoice_id
          AND status IN (
              'under_review',
              'approved'
          )
    ) THEN
        RAISE EXCEPTION 'SAAS_TRANSFER_EXISTS';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.saas_mp_payments
        WHERE invoice_id = v_invoice_id
           OR mp_payment_id = p_mp_payment_id
    ) THEN
        RAISE EXCEPTION 'SAAS_MP_PAYMENT_EXISTS';
    END IF;

    -- ==================================================
    -- Enter controlled settlement state
    -- ==================================================

    UPDATE public.saas_mp_orders
    SET
        status = 'settling',
        settlement_transaction_id = p_mp_payment_id,
        mp_status = p_mp_status,
        mp_status_detail = p_mp_status_detail,
        updated_at = NOW()
    WHERE id = v_order.id;

    -- ==================================================
    -- Register financial payment
    -- ==================================================

    INSERT INTO public.saas_mp_payments (
        invoice_id,
        gym_id,
        mp_payment_id,
        mp_account_id,
        amount,
        currency,
        provider_status
    )
    VALUES (
        v_invoice_id,
        v_gym_id,
        p_mp_payment_id,
        p_mp_seller_id,
        p_amount,
        p_currency,
        'approved'
    )
    RETURNING id INTO v_payment_id;

    -- ==================================================
    -- Mark invoice as paid
    -- ==================================================

    UPDATE public.saas_invoices
    SET
        status = 'paid',
        paid_at = NOW()
    WHERE id = v_invoice_id
      AND gym_id = v_gym_id
      AND status IN (
          'pending',
          'overdue'
      );

    IF NOT FOUND THEN
        RAISE EXCEPTION 'SAAS_INVOICE_SETTLEMENT_FAILED';
    END IF;

    -- ==================================================
    -- Complete order settlement
    -- ==================================================

    UPDATE public.saas_mp_orders
    SET
        status = 'processed',
        payment_id = v_payment_id,
        settlement_transaction_id = NULL,
        processed_at = NOW(),
        updated_at = NOW(),
        creation_lock_id = NULL,
        creation_lock_until = NULL,
        last_error_code = NULL,
        reconciliation_last_error_code = NULL
    WHERE id = v_order.id
      AND status = 'settling';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'SAAS_MP_SETTLEMENT_FAILED';
    END IF;

    RETURN v_payment_id;

END;

$function$;

-- ======================================================
-- Restrict public execution
-- ======================================================

REVOKE ALL ON FUNCTION
    public.settle_kivra_saas_mp_order(
        TEXT,
        TEXT,
        TEXT,
        TEXT,
        TEXT,
        NUMERIC,
        TEXT,
        TEXT,
        TEXT
    )
FROM PUBLIC;

COMMIT;