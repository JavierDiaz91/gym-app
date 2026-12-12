import 'server-only';
import { getSession } from '@/app/actions';
import { sql } from '@/lib/db';

export async function getAdminAnalytics() {
  const session = await getSession();
  if (!session || session.role !== 'admin' || session.gymId == null) return null;
  const gymId = session.gymId;
  const [gym] = await sql`SELECT id FROM public.gyms WHERE id = ${gymId} AND status = 'active'`;
  if (!gym) return null;
  const rows = await sql`SELECT module_code FROM public.saas_module_roles WHERE role = 'admin' AND public.kivra_gym_module_enabled(${gymId}::integer, module_code, 'admin')`;
  const modules = new Set(rows.map(r => String(r.module_code)));
  if (!modules.has('dashboard')) return null;
  async function safe<T>(name: string, run: () => Promise<T>): Promise<T | null> {
    try { return await run(); } catch (error) { console.error(`Dashboard ${name}:`, error); return null; }
  }
  const [attendance, revenue, alerts, members] = await Promise.all([
    modules.has('attendance') ? safe('attendance', async () => {
      const rows = await sql`WITH bounds AS (SELECT (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date AS today), days AS (SELECT today - n AS day FROM bounds CROSS JOIN generate_series(0,6) n), counts AS (
        SELECT (a.check_in AT TIME ZONE 'UTC' AT TIME ZONE 'America/Argentina/Buenos_Aires')::date AS day, count(*) AS total
        FROM public.attendance a JOIN public.members m ON m.id = a.member_id CROSS JOIN bounds b
        WHERE m.gym_id = ${gymId} AND a.check_in >= ((b.today - 6)::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires' AT TIME ZONE 'UTC') AND a.check_in < ((b.today + 1)::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires' AT TIME ZONE 'UTC') GROUP BY 1)
        SELECT to_char(d.day,'DD/MM') AS date, coalesce(c.total,0) AS total FROM days d LEFT JOIN counts c USING(day) ORDER BY d.day`;
      return rows.map(r => ({date:String(r.date), visitas:Number(r.total)}));
    }) : null,
    modules.has('payments') ? safe('revenue', async () => {
      const rows = await sql`WITH bounds AS (SELECT date_trunc('month',now() AT TIME ZONE 'America/Argentina/Buenos_Aires') AS current_month), months AS (SELECT current_month - n * interval '1 month' AS month FROM bounds CROSS JOIN generate_series(0,5) n), totals AS (
        SELECT date_trunc('month',p.payment_date AT TIME ZONE 'UTC' AT TIME ZONE 'America/Argentina/Buenos_Aires') AS month, sum(p.amount) AS total FROM public.payments p JOIN public.members m ON m.id=p.member_id CROSS JOIN bounds b
        WHERE m.gym_id=${gymId} AND p.status='completed' AND p.payment_date >= ((b.current_month - interval '5 months') AT TIME ZONE 'America/Argentina/Buenos_Aires' AT TIME ZONE 'UTC') AND p.payment_date < ((b.current_month + interval '1 month') AT TIME ZONE 'America/Argentina/Buenos_Aires' AT TIME ZONE 'UTC') GROUP BY 1)
        SELECT to_char(m.month,'MM/YY') AS date, coalesce(t.total,0) AS total FROM months m LEFT JOIN totals t USING(month) ORDER BY m.month`;
      return rows.map(r=>({date:String(r.date), total:Number(r.total)}));
    }) : null,
    modules.has('memberships') ? safe('memberships', async () => {
      const [r] = await sql`WITH b AS (SELECT (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date AS today) SELECT count(*) FILTER (WHERE s.status='active' AND s.start_date<=b.today AND s.end_date>b.today) AS active, count(*) FILTER (WHERE s.status='active' AND s.start_date<=b.today AND s.end_date>b.today AND s.end_date<=b.today+7) AS upcoming, count(*) FILTER (WHERE s.status='expired' OR (s.status='active' AND s.end_date<=b.today)) AS expired, count(*) FILTER (WHERE s.payment_status='pending' AND s.status IN ('active','scheduled')) AS pending FROM public.subscriptions s JOIN public.members m ON m.id=s.member_id CROSS JOIN b WHERE m.gym_id=${gymId}`;
      return {active:Number(r.active), upcoming:Number(r.upcoming), expired:Number(r.expired), pending:modules.has('payments') ? Number(r.pending) : null};
    }) : null,
    modules.has('members') ? safe('members', async () => {
      const [r] = await sql`SELECT count(*) FILTER (WHERE status='active') AS active, count(*) FILTER (WHERE status='inactive') AS inactive, count(*) FILTER (WHERE status='suspended') AS suspended, count(*) AS total FROM public.members WHERE gym_id=${gymId}`;
      return {active:Number(r.active), inactive:Number(r.inactive), suspended:Number(r.suspended), total:Number(r.total)};
    }) : null,
  ]);
  return {attendance,revenue,alerts,members};
}
