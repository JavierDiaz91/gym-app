import { NextResponse } from "next/server";
import { getSession } from "@/app/actions";
import { sql } from "@/lib/db";
import { membershipNotificationEvents, type PaidPeriod } from "@/lib/member-notification-events";

export const dynamic = "force-dynamic";

async function recipient() {
  const session = await getSession();
  if (session?.role !== "member" || session.gymId == null) return null;
  const rows = await sql`
    SELECT m.id, m.gym_id, m.status, public.kivra_today()::text AS today,
           COALESCE(p.expiration_days, 3) AS expiration_days,
           COALESCE(p.membership_expiring, true) AS expiring,
           COALESCE(p.membership_expired, true) AS expired
    FROM public.members m
    JOIN public.gyms g ON g.id = m.gym_id AND g.status = 'active'
    LEFT JOIN public.gym_notification_preferences p ON p.gym_id = m.gym_id
    WHERE m.user_id = ${session.id} AND m.gym_id = ${session.gymId}
    LIMIT 2
  `;
  return rows.length === 1 ? rows[0] : null;
}

const headers = { "Cache-Control": "no-store" };
const denied = () => NextResponse.json({ error: "Acceso denegado" }, { status: 403, headers });

export async function GET() {
  try {
    const member = await recipient();
    if (!member) return denied();
    const gymId = Number(member.gym_id);
    const memberId = Number(member.id);
    if (member.status === "active") {
      const rows = await sql`
        SELECT s.id, s.start_date::date::text AS start_date,
               s.end_date::date::text AS end_date, s.status
        FROM public.subscriptions s
        JOIN public.membership_plans p ON p.id = s.plan_id AND p.gym_id = ${gymId}
        WHERE s.member_id = ${memberId} AND s.payment_status = 'paid'
          AND s.status IN ('active', 'scheduled', 'expired')
      `;
      const events = membershipNotificationEvents(rows.map(row => ({
        id: Number(row.id),
        start_date: String(row.start_date),
        end_date: String(row.end_date),
        status: String(row.status),
      } satisfies PaidPeriod)), String(member.today), {
        expirationDays: Number(member.expiration_days),
        expiring: member.expiring === true,
        expired: member.expired === true,
      });
      for (const event of events) {
        await sql`
          INSERT INTO public.member_notifications
            (gym_id, member_id, event_type, title, message, event_key, reference_id)
          VALUES (${gymId}, ${memberId}, ${event.type}, ${event.title},
                  ${event.message}, ${event.key}, ${event.referenceId})
          ON CONFLICT (gym_id, member_id, event_key) DO NOTHING
        `;
      }
    }
    const [items, counts] = await Promise.all([
      sql`SELECT id::text, event_type, title, message, read_at, created_at
          FROM public.member_notifications WHERE gym_id = ${gymId} AND member_id = ${memberId}
          ORDER BY created_at DESC, id DESC LIMIT 100`,
      sql`SELECT count(*)::integer AS unread FROM public.member_notifications
          WHERE gym_id = ${gymId} AND member_id = ${memberId} AND read_at IS NULL`,
    ]);
    return NextResponse.json({ items, unread: counts[0].unread }, { headers });
  } catch (error) {
    console.error("Member notifications load failed", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "No se pudieron cargar las notificaciones" }, { status: 500, headers });
  }
}

export async function PATCH(request: Request) {
  try {
    if (request.headers.get("origin") !== new URL(request.url).origin) return denied();
    const member = await recipient();
    if (!member) return denied();
    const gymId = Number(member.gym_id);
    const memberId = Number(member.id);
    const body = await request.json().catch(() => null);
    if (body?.all === true && body.id === undefined) {
      await sql`UPDATE public.member_notifications SET read_at = now()
        WHERE gym_id = ${gymId} AND member_id = ${memberId} AND read_at IS NULL`;
    } else if (typeof body?.id === "string" && /^[1-9][0-9]{0,18}$/.test(body.id)
        && (body.id.length < 19 || body.id <= "9223372036854775807") && body.all === undefined) {
      await sql`UPDATE public.member_notifications SET read_at = now()
        WHERE gym_id = ${gymId} AND member_id = ${memberId} AND id = ${body.id}::bigint AND read_at IS NULL`;
    } else {
      return NextResponse.json({ error: "Solicitud inválida" }, { status: 400, headers });
    }
    return NextResponse.json({ success: true }, { headers });
  } catch (error) {
    console.error("Member notification update failed", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "No se pudo actualizar la notificación" }, { status: 500, headers });
  }
}
