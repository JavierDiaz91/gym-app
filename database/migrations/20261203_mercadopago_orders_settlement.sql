
BEGIN;

CREATE OR REPLACE FUNCTION public.settle_gym_mercadopago_order(
    p_mp_order_id TEXT,
    p_mp_seller_id TEXT,
    p_mp_application_id TEXT,
    p_external_reference TEXT,
    p_transaction_id TEXT,
    p_amount NUMERIC,
    p_currency TEXT,
    p_mp_status TEXT,
    p_mp_status_detail TEXT
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
    v_order public.mercadopago_orders%ROWTYPE;
    v_payment_id INTEGER;
BEGIN

    -- =================================================
    -- 1. Validar los datos recibidos
    -- =================================================

    IF p_mp_order_id IS NULL
       OR p_mp_order_id !~ '^ORD[A-Z0-9]{1,97}$'
    THEN
        RAISE EXCEPTION 'INVALID_MP_ORDER_ID';
    END IF;

    IF p_transaction_id IS NULL
       OR p_transaction_id !~ '^[0-9]{1,30}$'
    THEN
        RAISE EXCEPTION 'INVALID_MP_TRANSACTION_ID';
    END IF;

    IF p_amount IS NULL
       OR p_amount <= 0
       OR p_amount::TEXT IN ('NaN', 'Infinity', '-Infinity')
       OR p_amount <> ROUND(p_amount, 2)
    THEN
        RAISE EXCEPTION 'INVALID_PAYMENT_AMOUNT';
    END IF;

    IF p_currency IS DISTINCT FROM 'ARS' THEN
        RAISE EXCEPTION 'INVALID_PAYMENT_CURRENCY';
    END IF;

    IF p_mp_status IS DISTINCT FROM 'processed'
       OR p_mp_status_detail IS DISTINCT FROM 'accredited'
    THEN
        RAISE EXCEPTION 'ORDER_NOT_ACCREDITED';
    END IF;

    -- =================================================
    -- 2. Obtener y bloquear la orden local
    -- =================================================

    SELECT *
    INTO v_order
    FROM public.mercadopago_orders
    WHERE mp_order_id = p_mp_order_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'ORDER_NOT_FOUND';
    END IF;

    -- =================================================
    -- 3. Validar la identidad de la orden
    -- =================================================

    IF v_order.mp_seller_id
           IS DISTINCT FROM p_mp_seller_id
       OR v_order.mp_application_id
           IS DISTINCT FROM p_mp_application_id
       OR v_order.external_reference
           IS DISTINCT FROM p_external_reference
    THEN
        RAISE EXCEPTION 'ORDER_CONTEXT_MISMATCH';
    END IF;

    -- =================================================
    -- 4. Validar importe y moneda persistidos
    -- =================================================

    IF v_order.amount IS DISTINCT FROM p_amount THEN
        RAISE EXCEPTION 'ORDER_AMOUNT_MISMATCH';
    END IF;

    IF v_order.currency IS DISTINCT FROM p_currency THEN
        RAISE EXCEPTION 'ORDER_CURRENCY_MISMATCH';
    END IF;

    -- =================================================
    -- 5. Control de idempotencia
    -- =================================================

    IF v_order.status = 'processed' THEN

        IF v_order.payment_id IS NULL THEN
            RAISE EXCEPTION 'ORDER_PAYMENT_INCONSISTENT';
        END IF;

        SELECT p.id
        INTO v_payment_id
        FROM public.payments p
        WHERE p.id = v_order.payment_id
          AND p.transaction_id = p_transaction_id
          AND p.member_id = v_order.member_id
          AND p.subscription_id = v_order.subscription_id
          AND p.amount = v_order.amount
          AND p.payment_method = 'mercadopago'
          AND p.status = 'completed';

        IF NOT FOUND THEN
            RAISE EXCEPTION 'ORDER_PAYMENT_MISMATCH';
        END IF;

        RETURN v_payment_id;

    END IF;

    IF v_order.status <> 'created' THEN
        RAISE EXCEPTION 'INVALID_LOCAL_ORDER_STATUS';
    END IF;

    IF v_order.payment_id IS NOT NULL THEN
        RAISE EXCEPTION 'ORDER_PAYMENT_INCONSISTENT';
    END IF;

    -- =================================================
    -- 6. Validar aislamiento entre gimnasios
    -- =================================================

    IF NOT EXISTS (
        SELECT 1
        FROM public.members m
        INNER JOIN public.membership_plans p
            ON p.id = v_order.plan_id
        INNER JOIN public.subscriptions s
            ON s.id = v_order.subscription_id
        WHERE m.id = v_order.member_id
          AND m.gym_id = v_order.gym_id
          AND p.gym_id = v_order.gym_id
          AND s.member_id = m.id
          AND s.plan_id = p.id
    ) THEN
        RAISE EXCEPTION 'ORDER_MEMBERSHIP_MISMATCH';
    END IF;

    -- =================================================
    -- 7. Registrar el pago y actualizar la membresía
    -- =================================================

    SELECT public.record_gym_membership_payment_v2(
        v_order.gym_id,
        v_order.member_id,
        v_order.plan_id,
        'mercadopago',
        p_transaction_id,
        'Mercado Pago Orders: ' || p_mp_order_id,
        v_order.amount,
        v_order.subscription_id
    )
    INTO v_payment_id;

    IF v_payment_id IS NULL OR v_payment_id <= 0 THEN
        RAISE EXCEPTION 'PAYMENT_SETTLEMENT_FAILED';
    END IF;

    -- =================================================
    -- 8. Marcar la orden como procesada
    -- =================================================

    UPDATE public.mercadopago_orders
    SET
        status = 'processed',
        mp_status = p_mp_status,
        mp_status_detail = p_mp_status_detail,
        payment_id = v_payment_id,
        processed_at = NOW(),
        updated_at = NOW()
    WHERE id = v_order.id
      AND status = 'created'
      AND payment_id IS NULL;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'ORDER_UPDATE_FAILED';
    END IF;

    -- =================================================
    -- 9. Devolver el identificador del pago
    -- =================================================

    RETURN v_payment_id;

END;
$$;

-- Impedir la ejecución pública de la función.

REVOKE ALL ON FUNCTION public.settle_gym_mercadopago_order(
    TEXT,
    TEXT,
    TEXT,
    TEXT,
    TEXT,
    NUMERIC,
    TEXT,
    TEXT,
    TEXT
) FROM PUBLIC;

COMMIT;
