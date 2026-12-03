
BEGIN;

-- =====================================================
-- KIVRA - Mercado Pago Orders
-- Transactional payment protection
-- =====================================================

-- =====================================================
-- 1. Protect order creation
-- =====================================================

CREATE OR REPLACE FUNCTION public.guard_mp_order_creation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
BEGIN
    PERFORM 1
    FROM public.members
    WHERE id = NEW.member_id
      AND gym_id = NEW.gym_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'ORDER_MEMBER_NOT_FOUND';
    END IF;

    PERFORM 1
    FROM public.subscriptions s
    INNER JOIN public.membership_plans p
        ON p.id = s.plan_id
    WHERE s.id = NEW.subscription_id
      AND s.member_id = NEW.member_id
      AND s.plan_id = NEW.plan_id
      AND p.gym_id = NEW.gym_id
      AND p.access_mode = 'monthly'
      AND p.is_active = true
      AND s.payment_status = 'pending'
      AND s.status IN ('active', 'scheduled')
      AND s.end_date > CURRENT_DATE
      AND p.price = NEW.amount
    FOR UPDATE OF s;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'ORDER_SUBSCRIPTION_NOT_AVAILABLE';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.payments
        WHERE subscription_id = NEW.subscription_id
          AND status = 'completed'
    ) THEN
        RAISE EXCEPTION 'ORDER_SUBSCRIPTION_ALREADY_PAID';
    END IF;

    RETURN NEW;
END;
$function$;

REVOKE ALL
ON FUNCTION public.guard_mp_order_creation()
FROM PUBLIC;

DROP TRIGGER IF EXISTS trg_guard_mp_order_creation
ON public.mercadopago_orders;

CREATE TRIGGER trg_guard_mp_order_creation
BEFORE INSERT
ON public.mercadopago_orders
FOR EACH ROW
EXECUTE FUNCTION public.guard_mp_order_creation();


-- =====================================================
-- 2. Add internal settlement state
-- =====================================================

ALTER TABLE public.mercadopago_orders
DROP CONSTRAINT mercadopago_orders_status_check;

ALTER TABLE public.mercadopago_orders
ADD CONSTRAINT mercadopago_orders_status_check
CHECK (
    status IN (
        'creating',
        'created',
        'settling',
        'processed',
        'failed',
        'cancelled',
        'expired',
        'requires_review'
    )
);

ALTER TABLE public.mercadopago_orders
ADD COLUMN settlement_transaction_id VARCHAR(30);

ALTER TABLE public.mercadopago_orders
ADD CONSTRAINT mp_orders_settlement_transaction_check
CHECK (
    (
        status = 'settling'
        AND settlement_transaction_id IS NOT NULL
        AND settlement_transaction_id ~ '^[0-9]{1,30}$'
    )
    OR
    (
        status <> 'settling'
        AND settlement_transaction_id IS NULL
    )
);

DROP INDEX public.ux_mp_orders_open_subscription;

CREATE UNIQUE INDEX ux_mp_orders_open_subscription
ON public.mercadopago_orders(subscription_id)
WHERE status IN (
    'creating',
    'created',
    'settling',
    'requires_review'
);


-- =====================================================
-- 3. Protect payment registration
-- =====================================================

CREATE OR REPLACE FUNCTION public.guard_manual_payment_mp_order()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
DECLARE
    v_order public.mercadopago_orders%ROWTYPE;
BEGIN
    IF NEW.status IS DISTINCT FROM 'completed' THEN
        RETURN NEW;
    END IF;

    PERFORM 1
    FROM public.members
    WHERE id = NEW.member_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Miembro no encontrado';
    END IF;

    SELECT *
    INTO v_order
    FROM public.mercadopago_orders
    WHERE subscription_id = NEW.subscription_id
      AND status IN (
          'creating',
          'created',
          'settling',
          'requires_review'
      )
    LIMIT 1;

    IF FOUND THEN

        -- Only the matching internal settlement is allowed.
        IF v_order.status = 'settling'
           AND NEW.payment_method = 'mercadopago'
           AND NEW.member_id = v_order.member_id
           AND NEW.subscription_id = v_order.subscription_id
           AND NEW.amount = v_order.amount
           AND NEW.transaction_id =
               v_order.settlement_transaction_id
        THEN
            RETURN NEW;
        END IF;

        RAISE EXCEPTION
            'Existe una orden de Mercado Pago pendiente para esta membresia. Debe resolverse antes de registrar otro pago.';

    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.mercadopago_orders
        WHERE subscription_id = NEW.subscription_id
          AND status = 'processed'
    ) THEN
        RAISE EXCEPTION 'ORDER_SUBSCRIPTION_ALREADY_PAID';
    END IF;

    RETURN NEW;
END;
$function$;

REVOKE ALL
ON FUNCTION public.guard_manual_payment_mp_order()
FROM PUBLIC;

DROP TRIGGER IF EXISTS trg_guard_manual_payment_mp_order
ON public.payments;

CREATE TRIGGER trg_guard_manual_payment_mp_order
BEFORE INSERT
ON public.payments
FOR EACH ROW
EXECUTE FUNCTION public.guard_manual_payment_mp_order();


-- =====================================================
-- 4. Atomic order settlement
-- =====================================================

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
AS $function$
DECLARE
    v_order public.mercadopago_orders%ROWTYPE;
    v_payment_id INTEGER;
    v_member_id INTEGER;
    v_gym_id INTEGER;
BEGIN

    -- Validate incoming data.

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
       OR p_amount::TEXT IN (
           'NaN', 'Infinity', '-Infinity'
       )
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

    -- Identify member before acquiring locks.

    SELECT member_id, gym_id
    INTO v_member_id, v_gym_id
    FROM public.mercadopago_orders
    WHERE mp_order_id = p_mp_order_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'ORDER_NOT_FOUND';
    END IF;

    -- Always lock member first.

    PERFORM 1
    FROM public.members
    WHERE id = v_member_id
      AND gym_id = v_gym_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'ORDER_MEMBER_NOT_FOUND';
    END IF;

    -- Lock and reread the order.

    SELECT *
    INTO v_order
    FROM public.mercadopago_orders
    WHERE mp_order_id = p_mp_order_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'ORDER_NOT_FOUND';
    END IF;

    IF v_order.member_id IS DISTINCT FROM v_member_id
       OR v_order.gym_id IS DISTINCT FROM v_gym_id
    THEN
        RAISE EXCEPTION 'ORDER_CONTEXT_MISMATCH';
    END IF;

    -- Validate persisted order identity.

    IF v_order.mp_seller_id
           IS DISTINCT FROM p_mp_seller_id
       OR v_order.mp_application_id
           IS DISTINCT FROM p_mp_application_id
       OR v_order.external_reference
           IS DISTINCT FROM p_external_reference
    THEN
        RAISE EXCEPTION 'ORDER_CONTEXT_MISMATCH';
    END IF;

    IF v_order.amount IS DISTINCT FROM p_amount THEN
        RAISE EXCEPTION 'ORDER_AMOUNT_MISMATCH';
    END IF;

    IF v_order.currency IS DISTINCT FROM p_currency THEN
        RAISE EXCEPTION 'ORDER_CURRENCY_MISMATCH';
    END IF;

    -- Idempotency for already settled orders.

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

    -- Validate tenant and membership relationships.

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

    -- Authorize only this transaction for settlement.

    UPDATE public.mercadopago_orders
    SET status = 'settling',
        settlement_transaction_id = p_transaction_id,
        updated_at = NOW()
    WHERE id = v_order.id
      AND status = 'created'
      AND payment_id IS NULL;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'ORDER_SETTLEMENT_LOCK_FAILED';
    END IF;

    -- Reuse existing membership payment logic.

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

    -- Complete settlement and clear internal state.

    UPDATE public.mercadopago_orders
    SET status = 'processed',
        mp_status = p_mp_status,
        mp_status_detail = p_mp_status_detail,
        payment_id = v_payment_id,
        settlement_transaction_id = NULL,
        processed_at = NOW(),
        updated_at = NOW()
    WHERE id = v_order.id
      AND status = 'settling'
      AND settlement_transaction_id = p_transaction_id
      AND payment_id IS NULL;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'ORDER_UPDATE_FAILED';
    END IF;

    RETURN v_payment_id;

END;
$function$;

REVOKE ALL
ON FUNCTION public.settle_gym_mercadopago_order(
    TEXT, TEXT, TEXT, TEXT, TEXT,
    NUMERIC, TEXT, TEXT, TEXT
)
FROM PUBLIC;

COMMIT;
