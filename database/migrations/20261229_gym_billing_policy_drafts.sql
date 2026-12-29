-- DEV only. Append-only draft policies. No trigger or function changes to existing billing.
-- No historical subscription is migrated, repriced or activated.
BEGIN;
CREATE TABLE public.gym_billing_policy_drafts (
  gym_id integer NOT NULL REFERENCES public.gyms(id) ON DELETE CASCADE,
  revision integer NOT NULL CHECK (revision > 0),
  billing_mode text NOT NULL CHECK (billing_mode IN ('rolling', 'calendar_full', 'calendar_prorated')),
  due_day smallint NOT NULL CHECK (due_day BETWEEN 1 AND 31),
  grace_days smallint NOT NULL CHECK (grace_days BETWEEN 0 AND 31),
  surcharge_mode text NOT NULL CHECK (surcharge_mode IN ('none', 'fixed', 'daily', 'percent')),
  surcharge_cents bigint NOT NULL CHECK (surcharge_cents BETWEEN 0 AND 10000000000),
  rate_basis_points integer NOT NULL CHECK (rate_basis_points BETWEEN 0 AND 10000),
  cap_cents bigint NOT NULL CHECK (cap_cents BETWEEN 0 AND 10000000000),
  created_by integer REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (gym_id, revision),
  CHECK (billing_mode <> 'rolling' OR due_day = 1),
  CHECK (
    (surcharge_mode = 'none' AND surcharge_cents = 0 AND rate_basis_points = 0 AND cap_cents = 0 AND grace_days = 0)
    OR (surcharge_mode IN ('fixed', 'daily') AND surcharge_cents > 0 AND rate_basis_points = 0 AND cap_cents >= surcharge_cents)
    OR (surcharge_mode = 'percent' AND surcharge_cents = 0 AND rate_basis_points > 0 AND cap_cents > 0)
  )
);
REVOKE ALL ON TABLE public.gym_billing_policy_drafts FROM PUBLIC;
COMMENT ON TABLE public.gym_billing_policy_drafts IS 'Drafts only. Not read by membership or payment execution. Apply only on DEV until integrated settlement is reviewed.';
COMMIT;
