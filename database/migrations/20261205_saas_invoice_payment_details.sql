-- Kivra SaaS
-- Identificacion centralizada de medios de pago
-- 2026-12-05

BEGIN;

CREATE OR REPLACE VIEW public.saas_invoice_payment_details
WITH (security_invoker = true)
AS
SELECT
    i.id AS invoice_id,
    i.gym_id,
    i.status AS invoice_status,
    i.amount AS invoice_amount,
    i.paid_at,

    CASE
        WHEN i.status <> 'paid' THEN NULL
        WHEN p.payment_count > 1 THEN 'conflict'
        WHEN p.payment_count = 0 THEN 'unknown'
        ELSE p.payment_method
    END AS payment_method,

    CASE
        WHEN i.status = 'paid'
         AND p.payment_count = 1
        THEN p.payment_reference
        ELSE NULL
    END AS payment_reference,

    p.payment_count AS registered_payments

FROM public.saas_invoices i

LEFT JOIN LATERAL (
    SELECT
        COUNT(*) AS payment_count,
        MAX(payments.method) AS payment_method,
        MAX(payments.reference) AS payment_reference
    FROM (
        -- Pagos en efectivo
        SELECT
            'cash'::text AS method,
            c.receipt_reference::text AS reference
        FROM public.saas_cash_payments c
        WHERE c.invoice_id = i.id
          AND c.gym_id = i.gym_id

        UNION ALL

        -- Pagos acreditados por Mercado Pago
        SELECT
            'mercadopago'::text AS method,
            mp.mp_payment_id::text AS reference
        FROM public.saas_mp_payments mp
        WHERE mp.invoice_id = i.id
          AND mp.gym_id = i.gym_id
          AND mp.provider_status = 'approved'

        UNION ALL

        -- Transferencias bancarias aprobadas
        SELECT
            'bank_transfer'::text AS method,
            t.operation_number::text AS reference
        FROM public.saas_transfer_submissions t
        WHERE t.invoice_id = i.id
          AND t.gym_id = i.gym_id
          AND t.status = 'approved'

    ) AS payments
) p ON TRUE;

REVOKE ALL ON public.saas_invoice_payment_details
FROM PUBLIC;

COMMIT;