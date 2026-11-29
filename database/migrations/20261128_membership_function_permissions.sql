BEGIN;

REVOKE EXECUTE ON FUNCTION
public.renew_gym_membership(
    integer, integer, integer, text, numeric
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION
public.renew_gym_membership(
    integer, integer, integer, text, numeric
) TO neondb_owner;

REVOKE EXECUTE ON FUNCTION
public.record_gym_membership_payment_v2(
    integer, integer, integer, text,
    text, text, numeric, integer
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION
public.record_gym_membership_payment_v2(
    integer, integer, integer, text,
    text, text, numeric, integer
) TO neondb_owner;

COMMIT;