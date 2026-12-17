-- KIVRA - Configuracion de imagenes comerciales.
-- Almacena referencias a imagenes publicadas.
-- No modifica configuraciones financieras existentes.

BEGIN;

ALTER TABLE public.saas_settings
ADD COLUMN IF NOT EXISTS landing_media JSONB
NOT NULL DEFAULT '{}'::jsonb;

COMMIT;
