// Read-only inbox projection. Scope is derived from the authenticated session by the route.
export type InboxScope = { kind: "admin"; gymId: number } |
  { kind: "member"; gymId: number; memberId: number };

export function notificationInboxQuery(scope: InboxScope) {
  const member = scope.kind === "member";
  // Only fixed, internal identifiers are interpolated; all IDs are bound parameters.
  const table = member ? "public.member_notifications" : "public.gym_notifications";
  const memberFilter = member ? "AND n.member_id = $2::integer" : "";
  const ownerFilter = member ? "AND m.id = n.member_id" : "";
  const latestMemberFilter = member ? "AND latest.member_id = $2::integer" : "";
  const action = member ? "NULL::text" : "n.action_url";
  const parameters = member ? [scope.gymId, scope.memberId] : [scope.gymId];

  const query = `
    WITH scoped AS (
      SELECT n.*, ${action} AS inbox_action
      FROM ${table} n
      WHERE n.gym_id = $1::integer ${memberFilter}
        AND (n.read_at IS NULL OR n.id IN (
          SELECT latest.id FROM ${table} latest
          WHERE latest.gym_id = $1::integer ${latestMemberFilter}
          ORDER BY latest.created_at DESC, latest.id DESC LIMIT 100
        ))
    ), classified AS (
      SELECT n.id, n.event_type, n.title, n.message, n.inbox_action AS action_url,
             n.read_at, n.created_at,
             CASE
               WHEN m.id IS NULL OR n.event_type NOT IN ('membership_expiring', 'membership_expired')
                 THEN NULL
               WHEN split_part(n.event_key, ':', 1) IS DISTINCT FROM
                 CASE WHEN n.event_type = 'membership_expiring' THEN 'expiring' ELSE 'expired' END
                 OR split_part(n.event_key, ':', 2) IS DISTINCT FROM old.id::text
                 OR split_part(n.event_key, ':', 3) !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
                 THEN NULL
               WHEN EXISTS (
                 SELECT 1
                 FROM public.subscriptions replacement
                 JOIN public.membership_plans plan ON plan.id = replacement.plan_id AND plan.gym_id = m.gym_id
                 WHERE replacement.member_id = m.id AND replacement.id <> old.id
                   AND replacement.payment_status = 'paid'
                   AND (
                     replacement.status IN ('active', 'scheduled')
                     OR (replacement.status = 'expired' AND replacement.end_date <= public.kivra_today())
                   )
                   AND replacement.start_date < replacement.end_date
                   AND to_char(replacement.end_date, 'YYYY-MM-DD') > split_part(n.event_key, ':', 3)
                   AND (
                     replacement.start_date <= public.kivra_today()
                     OR (n.event_type = 'membership_expiring'
                       AND replacement.status IN ('active', 'scheduled')
                       AND replacement.end_date > public.kivra_today()
                       AND old.payment_status = 'paid' AND old.status IN ('active', 'scheduled')
                       AND old.start_date <= public.kivra_today() AND old.end_date > public.kivra_today()
                       AND replacement.start_date <= old.end_date
                       AND to_char(replacement.start_date, 'YYYY-MM-DD') <= split_part(n.event_key, ':', 3))
                   )
               ) THEN 'regularized'
               WHEN to_char(old.end_date, 'YYYY-MM-DD') IS DISTINCT FROM split_part(n.event_key, ':', 3)
                 THEN 'date_changed'
               ELSE NULL
             END AS resolution
      FROM scoped n
      LEFT JOIN public.subscriptions old
        ON n.event_type IN ('membership_expiring', 'membership_expired') AND old.id = n.reference_id
      LEFT JOIN public.members m ON m.id = old.member_id AND m.gym_id = n.gym_id ${ownerFilter}
    ), recent AS (
      SELECT * FROM classified ORDER BY created_at DESC, id DESC LIMIT 100
    )
    SELECT
      COALESCE((SELECT jsonb_agg(to_jsonb(r) || jsonb_build_object('id', r.id::text)
                               ORDER BY r.created_at DESC, r.id DESC) FROM recent r), '[]'::jsonb) AS items,
      (SELECT count(*)::integer FROM classified WHERE read_at IS NULL AND resolution IS NULL) AS unread
  `;
  return { query, parameters };
}
