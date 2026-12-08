-- Kivra SaaS
-- Acreditacion segura de pagos en efectivo
-- 2026-12-05

BEGIN;

SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.register_kivra_saas_cash_payment(
    p_invoice_id integer,
    p_actor_id integer,
    p_receipt_reference text,
    p_notes text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
    v_invoice public.saas_invoices%ROWTYPE;
    v_cash_payment_id bigint;
    v_reference text;
    v_notes text;
BEGIN
    -- Validar identificadores
    IF p_invoice_id IS NULL OR p_invoice_id <= 0
       OR p_actor_id IS NULL OR p_actor_id <= 0 THEN
        RETURN FALSE;
    END IF;

    -- Validar superadmin
    IF NOT EXISTS (
        SELECT 1
        FROM public.users
        WHERE id = p_actor_id
          AND role = 'superadmin'
    ) THEN
        RETURN FALSE;
    END IF;

    -- Normalizar datos
    v_reference := NULLIF(btrim(p_receipt_reference), '');
    v_notes := btrim(p_notes);

    IF v_notes IS NULL
       OR char_length(v_notes) NOT BETWEEN 1 AND 1000
       OR char_length(v_reference) > 120 THEN
        RETURN FALSE;
    END IF;

    -- Bloquear factura durante la operacion
    SELECT *
    INTO v_invoice
    FROM public.saas_invoices
    WHERE id = p_invoice_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN FALSE;
    END IF;

    -- Validar estado e importe
    IF v_invoice.status NOT IN ('pending', 'overdue')
       OR v_invoice.amount <= 0
       OR v_invoice.amount::text IN (
           'NaN', 'Infinity', '-Infinity'
       ) THEN
        RETURN FALSE;
    END IF;

    -- Impedir duplicacion de pagos en efectivo
    IF EXISTS (
        SELECT 1
        FROM public.saas_cash_payments
        WHERE invoice_id = p_invoice_id
    ) THEN
        RETURN FALSE;
    END IF;

    -- Impedir acreditacion si existe pago Mercado Pago
    IF EXISTS (
        SELECT 1
        FROM public.saas_mp_payments
        WHERE invoice_id = p_invoice_id
    ) THEN
        RETURN FALSE;
    END IF;

    -- Impedir acreditacion si existe transferencia
    -- aprobada o pendiente de revision
    IF EXISTS (
        SELECT 1
        FROM public.saas_transfer_submissions
        WHERE invoice_id = p_invoice_id
          AND status IN ('under_review', 'approved')
    ) THEN
        RETURN FALSE;
    END IF;

    -- Registrar pago en efectivo
    INSERT INTO public.saas_cash_payments (
        invoice_id,
        gym_id,
        amount,
        currency,
        receipt_reference,
        notes,
        received_by
    )
    VALUES (
        v_invoice.id,
        v_invoice.gym_id,
        v_invoice.amount,
        'ARS',
        v_reference,
        v_notes,
        p_actor_id
    )
    RETURNING id INTO v_cash_payment_id;

    -- Acreditar factura
    UPDATE public.saas_invoices
    SET status = 'paid',
        paid_at = NOW()
    WHERE id = v_invoice.id
      AND gym_id = v_invoice.gym_id;

    -- Registrar auditoria
    INSERT INTO public.saas_audit_log (
        actor_user_id,
        action,
        entity_type,
        entity_id,
        gym_id,
        details
    )
    VALUES (
        p_actor_id,
        'saas_cash_payment_credited',
        'saas_invoice',
        v_invoice.id::text,
        v_invoice.gym_id,
        jsonb_build_object(
            'cash_payment_id', v_cash_payment_id,
            'amount', v_invoice.amount,
            'currency', 'ARS',
            'payment_method', 'cash',
            'receipt_reference', v_reference,
            'notes', v_notes
        )
    );

    RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION
    public.register_kivra_saas_cash_payment(
        integer, integer, text, text
    )
FROM PUBLIC;

COMMIT;