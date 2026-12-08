-- Kivra SaaS Orders: explicit DEV/PROD contexts
-- Draft: validate on isolated database before deployment.
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.kivra_saas_mp_context_valid(
    p_is_test BOOLEAN,
    p_seller TEXT,
    p_application TEXT
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
    SELECT COALESCE(
        current_setting('neon.project_id', true)
            = 'long-leaf-93741547'
        AND (
            (
                current_setting('neon.branch_id', true)
                    = 'br-delicate-breeze-ahsbpulj'
                AND p_is_test = TRUE
                AND p_seller = '3437324738'
                AND p_application = '1092316834584192'
            )
            OR
            (
                current_setting('neon.branch_id', true)
                    = 'br-broad-brook-ahx2bk8j'
                AND p_is_test = FALSE
                AND p_seller = '168739289'
                AND p_application = '2662716748694306'
            )
        ),
        FALSE
    );
$$;

CREATE OR REPLACE FUNCTION public.kivra_saas_mp_order_id_valid(p_id text, p_is_test boolean)
RETURNS boolean LANGUAGE sql IMMUTABLE SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
 SELECT COALESCE(CASE WHEN p_is_test THEN p_id ~ '^ORDTST[A-Z0-9]{1,94}$'
 WHEN NOT p_is_test THEN p_id ~ '^ORD[A-Z0-9]{1,97}$' AND p_id NOT LIKE 'ORDTST%'
 ELSE FALSE END, FALSE);
$$;
REVOKE ALL ON FUNCTION public.kivra_saas_mp_context_valid(boolean,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.kivra_saas_mp_order_id_valid(text,boolean) FROM PUBLIC;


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
       OR NOT public.kivra_saas_mp_context_valid(p_is_test, p_mp_seller_id, p_mp_application_id)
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
           OR NOT public.kivra_saas_mp_context_valid(NEW.is_test, NEW.mp_seller_id, NEW.mp_application_id)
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

REVOKE ALL ON FUNCTION
    public.guard_kivra_saas_payment()
FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.register_kivra_saas_mp_incident(
    p_incident_type TEXT,
    p_incident_key TEXT,
    p_is_test BOOLEAN,
    p_invoice_id INTEGER DEFAULT NULL,
    p_gym_id INTEGER DEFAULT NULL,
    p_order_id UUID DEFAULT NULL,
    p_mp_order_id TEXT DEFAULT NULL,
    p_mp_payment_id TEXT DEFAULT NULL,
    p_mp_seller_id TEXT DEFAULT NULL,
    p_mp_application_id TEXT DEFAULT NULL,
    p_external_reference TEXT DEFAULT NULL,
    p_amount NUMERIC DEFAULT NULL,
    p_currency TEXT DEFAULT NULL,
    p_details JSONB DEFAULT '{}'::JSONB
)
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$

DECLARE
    v_incident_id BIGINT;
    v_incident_key TEXT;
    v_order public.saas_mp_orders%ROWTYPE;

BEGIN

    -- ==================================================
    -- Validate incident identity
    -- ==================================================

    v_incident_key := BTRIM(p_incident_key);

    IF v_incident_key IS NULL
       OR CHAR_LENGTH(v_incident_key) NOT BETWEEN 1 AND 200
    THEN
        RAISE EXCEPTION 'SAAS_INVALID_INCIDENT_KEY';
    END IF;

    IF p_incident_type IS NULL
       OR p_incident_type NOT IN (
            'duplicate_payment',
            'amount_mismatch',
            'currency_mismatch',
            'seller_mismatch',
            'application_mismatch',
            'reference_mismatch',
            'invoice_not_found',
            'invoice_not_payable',
            'payment_method_conflict',
            'unknown_order',
            'uncertain_creation',
            'settlement_failed',
            'unexpected_payment',
            'refund_detected',
            'chargeback_detected'
       )
    THEN
        RAISE EXCEPTION 'SAAS_INVALID_INCIDENT_TYPE';
    END IF;

    -- Require an explicit incident environment; provider identity is evidence.

    IF p_is_test IS NULL THEN
    RAISE EXCEPTION 'SAAS_INCIDENT_MODE_REQUIRED';
END IF;

IF NOT public.kivra_saas_mp_context_valid(
    p_is_test,
    CASE WHEN p_is_test
        THEN '3437324738'
        ELSE '168739289'
    END,
    CASE WHEN p_is_test
        THEN '1092316834584192'
        ELSE '2662716748694306'
    END
) THEN
    RAISE EXCEPTION 'SAAS_INCIDENT_CONTEXT_MISMATCH';
END IF;

    -- ==================================================
    -- Validate invoice context
    -- ==================================================

    IF (p_invoice_id IS NULL) <> (p_gym_id IS NULL) THEN
        RAISE EXCEPTION 'SAAS_INVALID_INCIDENT_CONTEXT';
    END IF;

    IF p_invoice_id IS NOT NULL THEN

        IF p_invoice_id <= 0 OR p_gym_id <= 0 THEN
            RAISE EXCEPTION 'SAAS_INVALID_INCIDENT_CONTEXT';
        END IF;

        IF NOT EXISTS (
            SELECT 1
            FROM public.saas_invoices
            WHERE id = p_invoice_id
              AND gym_id = p_gym_id
        ) THEN
            RAISE EXCEPTION 'SAAS_INCIDENT_INVOICE_MISMATCH';
        END IF;

    END IF;

    -- ==================================================
    -- Validate local order context
    -- ==================================================

    IF p_order_id IS NOT NULL THEN

        SELECT *
        INTO v_order
        FROM public.saas_mp_orders
        WHERE id = p_order_id;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'SAAS_INCIDENT_ORDER_NOT_FOUND';
        END IF;

        IF v_order.invoice_id IS DISTINCT FROM p_invoice_id
           OR v_order.gym_id IS DISTINCT FROM p_gym_id
           OR v_order.is_test IS DISTINCT FROM p_is_test
        THEN
            RAISE EXCEPTION 'SAAS_INCIDENT_ORDER_MISMATCH';
        END IF;

    END IF;

    -- ==================================================
    -- Validate provider identifiers
    -- ==================================================

    IF p_mp_order_id IS NOT NULL
       AND p_mp_order_id !~ '^ORD[A-Z0-9]{1,97}$'
    THEN
        RAISE EXCEPTION 'SAAS_INVALID_INCIDENT_MP_ORDER';
    END IF;

    IF p_mp_payment_id IS NOT NULL
       AND p_mp_payment_id !~ '^[0-9]{1,30}$'
    THEN
        RAISE EXCEPTION 'SAAS_INVALID_INCIDENT_MP_PAYMENT';
    END IF;

    IF p_mp_seller_id IS NOT NULL
       AND p_mp_seller_id !~ '^[0-9]{1,50}$'
    THEN
        RAISE EXCEPTION 'SAAS_INVALID_INCIDENT_SELLER';
    END IF;

    IF p_mp_application_id IS NOT NULL
       AND p_mp_application_id !~ '^[0-9]{1,50}$'
    THEN
        RAISE EXCEPTION 'SAAS_INVALID_INCIDENT_APPLICATION';
    END IF;

    IF p_external_reference IS NOT NULL
       AND CHAR_LENGTH(p_external_reference) > 150
    THEN
        RAISE EXCEPTION 'SAAS_INVALID_INCIDENT_REFERENCE';
    END IF;

    -- ==================================================
    -- Validate financial evidence
    -- ==================================================

    IF p_amount IS NOT NULL
       AND (
            p_amount < 0
            OR p_amount::TEXT IN (
                'NaN',
                'Infinity',
                '-Infinity'
            )
       )
    THEN
        RAISE EXCEPTION 'SAAS_INVALID_INCIDENT_AMOUNT';
    END IF;

    IF p_currency IS NOT NULL
       AND p_currency !~ '^[A-Z]{3}$'
    THEN
        RAISE EXCEPTION 'SAAS_INVALID_INCIDENT_CURRENCY';
    END IF;

    IF p_details IS NULL
       OR JSONB_TYPEOF(p_details) <> 'object'
       OR OCTET_LENGTH(p_details::TEXT) > 8192
    THEN
        RAISE EXCEPTION 'SAAS_INVALID_INCIDENT_DETAILS';
    END IF;

    -- ==================================================
    -- Register incident or increment occurrences
    -- ==================================================

    INSERT INTO public.saas_mp_payment_incidents AS i (
        invoice_id,
        gym_id,
        order_id,
        mp_order_id,
        mp_payment_id,
        mp_seller_id,
        mp_application_id,
        external_reference,
        incident_type,
        incident_key,
        amount,
        currency,
        is_test,
        details
    )
    VALUES (
        p_invoice_id,
        p_gym_id,
        p_order_id,
        p_mp_order_id,
        p_mp_payment_id,
        p_mp_seller_id,
        p_mp_application_id,
        p_external_reference,
        p_incident_type,
        v_incident_key,
        p_amount,
        p_currency,
        p_is_test,
        p_details
    )
    ON CONFLICT (incident_key)
    DO UPDATE SET
        occurrences = i.occurrences + 1,
        last_seen_at = GREATEST(
            i.last_seen_at,
            CLOCK_TIMESTAMP()
        )
    WHERE i.incident_type = EXCLUDED.incident_type
      AND i.is_test = EXCLUDED.is_test
      AND i.invoice_id
          IS NOT DISTINCT FROM EXCLUDED.invoice_id
      AND i.gym_id
          IS NOT DISTINCT FROM EXCLUDED.gym_id
      AND i.order_id
          IS NOT DISTINCT FROM EXCLUDED.order_id
      AND i.mp_order_id
          IS NOT DISTINCT FROM EXCLUDED.mp_order_id
      AND i.mp_payment_id
          IS NOT DISTINCT FROM EXCLUDED.mp_payment_id
      AND i.mp_seller_id
          IS NOT DISTINCT FROM EXCLUDED.mp_seller_id
      AND i.mp_application_id
          IS NOT DISTINCT FROM EXCLUDED.mp_application_id
      AND i.external_reference
          IS NOT DISTINCT FROM EXCLUDED.external_reference
      AND i.amount
          IS NOT DISTINCT FROM EXCLUDED.amount
      AND i.currency
          IS NOT DISTINCT FROM EXCLUDED.currency
    RETURNING i.id INTO v_incident_id;

    IF v_incident_id IS NULL THEN
        RAISE EXCEPTION 'SAAS_INCIDENT_KEY_CONFLICT';
    END IF;

    RETURN v_incident_id;

END;

$function$;

REVOKE ALL ON FUNCTION
    public.register_kivra_saas_mp_incident(
        TEXT,
        TEXT,
        BOOLEAN,
        INTEGER,
        INTEGER,
        UUID,
        TEXT,
        TEXT,
        TEXT,
        TEXT,
        TEXT,
        NUMERIC,
        TEXT,
        JSONB
    )
FROM PUBLIC;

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
    v_is_test BOOLEAN;

BEGIN

    -- ==================================================
    -- Validate provider identity
    -- ==================================================

    v_is_test := public.kivra_saas_mp_context_valid(TRUE, p_mp_seller_id, p_mp_application_id);

    IF NOT public.kivra_saas_mp_context_valid(v_is_test, p_mp_seller_id, p_mp_application_id) THEN
        RAISE EXCEPTION 'SAAS_MP_TEST_CONTEXT_MISMATCH';
    END IF;

    IF NOT public.kivra_saas_mp_order_id_valid(p_mp_order_id, v_is_test)
    THEN
        RAISE EXCEPTION 'SAAS_INVALID_MP_ORDER_ID';
    END IF;

    IF p_mp_payment_id IS NULL
       OR p_mp_payment_id !~ '^[0-9]{1,30}$'
    THEN
        RAISE EXCEPTION 'SAAS_INVALID_MP_PAYMENT_ID';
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

    IF v_order.is_test IS DISTINCT FROM v_is_test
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

    IF NOT public.kivra_saas_mp_context_valid(
        NEW.is_test,
        NEW.mp_seller_id,
        NEW.mp_application_id
    ) THEN
        RAISE EXCEPTION 'SAAS_MP_ORDER_CONTEXT_MISMATCH';
    END IF;

    IF NEW.mp_order_id IS NOT NULL
       AND NOT public.kivra_saas_mp_order_id_valid(
           NEW.mp_order_id,
           NEW.is_test
       )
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

REVOKE ALL ON FUNCTION
    public.guard_kivra_saas_mp_order_update()
FROM PUBLIC;

COMMIT;
