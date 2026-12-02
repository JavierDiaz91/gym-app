BEGIN;

ALTER TABLE public.tenant_payment_configs
ADD COLUMN IF NOT EXISTS live_mode BOOLEAN;

COMMENT ON COLUMN public.tenant_payment_configs.live_mode IS
'Mercado Pago OAuth environment: true=production, false=test, NULL=unverified';

COMMIT;