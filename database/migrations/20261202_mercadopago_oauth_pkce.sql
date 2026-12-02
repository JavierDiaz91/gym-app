BEGIN;

-- KIVRA SaaS
-- Seguridad adicional OAuth mediante PKCE (S256).

-- Invalidar autorizaciones temporales anteriores a PKCE.

DELETE FROM public.mercadopago_oauth_states;

-- Almacenar el verificador PKCE cifrado.

ALTER TABLE public.mercadopago_oauth_states
    ADD COLUMN pkce_verifier_encrypted TEXT NOT NULL;

COMMIT;