-- KIVRA SaaS
-- Idempotent financial incident registration
-- 2026-12-05

BEGIN;

SET LOCAL lock_timeout = '5s';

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

    -- DEV only.

    IF p_is_test IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'SAAS_INCIDENT_TEST_MODE_REQUIRED';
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

COMMIT;