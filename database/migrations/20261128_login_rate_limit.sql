-- Kivra SaaS
-- Persistent login rate limiting
-- Fecha: 2026-11-28

BEGIN;

CREATE TABLE IF NOT EXISTS public.admin_login_attempts (
    identity_hash text PRIMARY KEY,
    failures integer NOT NULL DEFAULT 0,
    window_started_at timestamptz NOT NULL DEFAULT now(),
    blocked_until timestamptz
);

CREATE INDEX IF NOT EXISTS idx_admin_login_attempts_window
ON public.admin_login_attempts (window_started_at);

CREATE INDEX IF NOT EXISTS idx_admin_login_attempts_blocked
ON public.admin_login_attempts (blocked_until)
WHERE blocked_until IS NOT NULL;

REVOKE ALL ON TABLE public.admin_login_attempts FROM PUBLIC;

GRANT SELECT, INSERT, UPDATE, DELETE
ON TABLE public.admin_login_attempts
TO neondb_owner;

COMMIT;