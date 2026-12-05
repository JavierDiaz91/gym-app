-- KIVRA SaaS
-- Bank transfer identity and state protection
-- 2026-12-05

BEGIN;

SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION
    public.guard_kivra_saas_transfer_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$

BEGIN

    -- ==================================================
    -- Protect original transfer identity and evidence
    -- ==================================================

    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.invoice_id IS DISTINCT FROM OLD.invoice_id
       OR NEW.gym_id IS DISTINCT FROM OLD.gym_id
       OR NEW.submitted_by IS DISTINCT FROM OLD.submitted_by
       OR NEW.operation_number
           IS DISTINCT FROM OLD.operation_number
       OR NEW.receipt_storage_key
           IS DISTINCT FROM OLD.receipt_storage_key
       OR NEW.receipt_content
           IS DISTINCT FROM OLD.receipt_content
       OR NEW.receipt_mime
           IS DISTINCT FROM OLD.receipt_mime
       OR NEW.submitted_at
           IS DISTINCT FROM OLD.submitted_at
       OR NEW.provisional_until
           IS DISTINCT FROM OLD.provisional_until
    THEN
        RAISE EXCEPTION 'SAAS_TRANSFER_EVIDENCE_IMMUTABLE';
    END IF;

    -- ==================================================
    -- Protect terminal transfer states
    -- ==================================================

    IF OLD.status IN (
        'approved',
        'rejected',
        'expired'
    ) THEN

        IF NEW IS DISTINCT FROM OLD THEN
            RAISE EXCEPTION 'SAAS_TRANSFER_FINALIZED_IMMUTABLE';
        END IF;

        RETURN NEW;

    END IF;

    -- ==================================================
    -- Validate initial state
    -- ==================================================

    IF OLD.status IS DISTINCT FROM 'under_review' THEN
        RAISE EXCEPTION 'SAAS_TRANSFER_INVALID_INITIAL_STATE';
    END IF;

    -- ==================================================
    -- Prevent changes without a state transition
    -- ==================================================

    IF NEW.status = 'under_review' THEN

        IF NEW IS DISTINCT FROM OLD THEN
            RAISE EXCEPTION 'SAAS_TRANSFER_UNEXPECTED_UPDATE';
        END IF;

        RETURN NEW;

    END IF;

    -- ==================================================
    -- Validate allowed transitions
    -- ==================================================

    IF NEW.status IS NULL
       OR NEW.status NOT IN (
           'approved',
           'rejected',
           'expired'
       )
    THEN
        RAISE EXCEPTION 'SAAS_TRANSFER_INVALID_TRANSITION';
    END IF;

    -- ==================================================
    -- Validate administrative review
    -- ==================================================

    IF NEW.status IN ('approved', 'rejected') THEN

        IF NEW.reviewed_at IS NULL
           OR NEW.reviewed_at < NEW.submitted_at
           OR NEW.reviewed_by IS NULL
        THEN
            RAISE EXCEPTION 'SAAS_TRANSFER_INVALID_REVIEW';
        END IF;

        IF NOT EXISTS (
            SELECT 1
            FROM public.users
            WHERE id = NEW.reviewed_by
              AND role = 'superadmin'
        ) THEN
            RAISE EXCEPTION 'SAAS_TRANSFER_INVALID_REVIEWER';
        END IF;

        IF NEW.review_notes IS NOT NULL
           AND CHAR_LENGTH(NEW.review_notes) > 1000
        THEN
            RAISE EXCEPTION 'SAAS_TRANSFER_REVIEW_NOTES_TOO_LONG';
        END IF;

    END IF;

    -- ==================================================
    -- Validate rejected transfers
    -- ==================================================

    IF NEW.status = 'rejected' THEN

        IF NEW.review_notes IS NULL
           OR CHAR_LENGTH(BTRIM(NEW.review_notes)) = 0
        THEN
            RAISE EXCEPTION 'SAAS_TRANSFER_REJECTION_REASON_REQUIRED';
        END IF;

    END IF;

    -- ==================================================
    -- Validate approved transfers
    -- ==================================================

    IF NEW.status = 'approved' THEN

        IF NEW.receipt_content IS NULL THEN
            RAISE EXCEPTION 'SAAS_TRANSFER_RECEIPT_REQUIRED';
        END IF;

        IF NOT EXISTS (
            SELECT 1
            FROM public.saas_invoices
            WHERE id = NEW.invoice_id
              AND gym_id = NEW.gym_id
              AND status = 'paid'
              AND paid_at IS NOT NULL
              AND amount > 0
        ) THEN
            RAISE EXCEPTION 'SAAS_TRANSFER_INVOICE_NOT_PAID';
        END IF;

        IF EXISTS (
            SELECT 1
            FROM public.saas_cash_payments
            WHERE invoice_id = NEW.invoice_id
        ) THEN
            RAISE EXCEPTION 'SAAS_TRANSFER_CASH_PAYMENT_CONFLICT';
        END IF;

        IF EXISTS (
            SELECT 1
            FROM public.saas_mp_payments
            WHERE invoice_id = NEW.invoice_id
        ) THEN
            RAISE EXCEPTION 'SAAS_TRANSFER_MP_PAYMENT_CONFLICT';
        END IF;

        IF EXISTS (
            SELECT 1
            FROM public.saas_mp_orders
            WHERE invoice_id = NEW.invoice_id
              AND status IN (
                  'creating',
                  'created',
                  'settling',
                  'requires_review',
                  'processed'
              )
        ) THEN
            RAISE EXCEPTION 'SAAS_TRANSFER_MP_ORDER_CONFLICT';
        END IF;

    END IF;

    -- ==================================================
    -- Validate expired transfers
    -- ==================================================

    IF NEW.status = 'expired' THEN

        IF NEW.provisional_until IS NULL
           OR NEW.provisional_until > NOW()
        THEN
            RAISE EXCEPTION 'SAAS_TRANSFER_EXPIRATION_NOT_DUE';
        END IF;

        IF NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at
           OR NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by
           OR NEW.review_notes IS DISTINCT FROM OLD.review_notes
        THEN
            RAISE EXCEPTION 'SAAS_TRANSFER_INVALID_EXPIRATION';
        END IF;

    END IF;

    RETURN NEW;

END;

$function$;

CREATE TRIGGER trg_saas_transfer_update_guard
BEFORE UPDATE
ON public.saas_transfer_submissions
FOR EACH ROW
EXECUTE FUNCTION
    public.guard_kivra_saas_transfer_update();

REVOKE ALL ON FUNCTION
    public.guard_kivra_saas_transfer_update()
FROM PUBLIC;

COMMIT;