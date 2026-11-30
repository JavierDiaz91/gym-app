BEGIN;

CREATE TABLE IF NOT EXISTS public.contact_rate_limits (
    identity_hash VARCHAR(64) PRIMARY KEY,
    attempts INTEGER NOT NULL DEFAULT 0
        CHECK (attempts >= 0),
    window_started_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_contact_rate_limits_window
ON public.contact_rate_limits (window_started_at);

REVOKE ALL ON public.contact_rate_limits FROM PUBLIC;

COMMIT;