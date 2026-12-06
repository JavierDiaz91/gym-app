BEGIN;

REVOKE EXECUTE
ON FUNCTION public.disconnect_gym_mercadopago(
    integer,
    integer,
    integer
)
FROM PUBLIC;

GRANT EXECUTE
ON FUNCTION public.disconnect_gym_mercadopago(
    integer,
    integer,
    integer
)
TO neondb_owner;

COMMIT;