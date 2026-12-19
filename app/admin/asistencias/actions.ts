"use server";

import { getSession } from "@/app/actions";
import { sql } from "@/lib/db";
import { attendanceToday, attendanceSearchTerm, validAttendanceFilter, ATTENDANCE_EXPORT_LIMIT, ATTENDANCE_PAGE_SIZES, attendanceCsv, type AttendanceFilter, type AttendanceMember, type AttendanceRow, type AttendanceHistory } from "@/lib/attendance-management";

async function attendanceGym() {
  const session = await getSession();
  if (!session || session.role !== "admin" || session.gymId == null) throw new Error("No autorizado");
  const [access] = await sql`
    SELECT public.kivra_gym_module_enabled(g.id, 'attendance'::text, 'admin'::text) AS enabled
    FROM public.gyms g WHERE g.id = ${session.gymId}::integer AND g.status = 'active'
  `;
  if (access?.enabled !== true) throw new Error("Módulo no habilitado");
  return session.gymId;
}

export async function searchAttendanceMembers(query: string): Promise<
  { success: true; members: AttendanceMember[]; truncated: boolean } | { success: false; error: string }
> {
  try {
    const gymId = await attendanceGym();
    if (typeof query !== "string" || !query.trim() || query.length > 120)
      return { success: false, error: "Ingresá un nombre, DNI, email o ID válido." };
    const { term, allowPartial } = attendanceSearchTerm(query);
    const rows = await sql`
      SELECT m.id, concat_ws(' ', m.first_name, m.last_name) AS name,
        COALESCE(NULLIF(m.email, ''), u.email, '') AS email, COALESCE(m.dni, '') AS dni, m.status
      FROM public.members m LEFT JOIN public.users u ON u.id = m.user_id
      WHERE m.gym_id = ${gymId} AND (
        m.id::text = ${term} OR lower(COALESCE(m.dni, '')) = ${term}
        OR (${allowPartial}::boolean AND (
          strpos(lower(concat_ws(' ', m.first_name, m.last_name)), ${term}) > 0
          OR strpos(lower(COALESCE(m.email, '')), ${term}) > 0
          OR strpos(lower(COALESCE(u.email, '')), ${term}) > 0
        ))
      )
      ORDER BY CASE WHEN m.id::text = ${term} OR lower(COALESCE(m.dni, '')) = ${term} THEN 0 ELSE 1 END,
        m.first_name, m.last_name, m.id LIMIT 26
    `;
    return { success: true, truncated: rows.length > 25, members: rows.slice(0, 25).map(r => ({
      id: Number(r.id), name: String(r.name), email: String(r.email), dni: String(r.dni), status: String(r.status)
    })) };
  } catch (error) {
    console.error("Error al buscar socios para asistencia", error);
    return { success: false, error: "No se pudo buscar socios. Verificá el acceso al módulo." };
  }
}

// check_in is stored as a UTC timestamp without timezone (existing dashboard convention).
// Use local date bounds transformed to UTC; keep the indexed check_in on the left.
function historyQueries(gymId: number | string, filter: AttendanceFilter) {
  const { term, allowPartial } = attendanceSearchTerm(filter.query);
  const count = () => sql`
    SELECT count(*) AS total
    FROM public.attendance a JOIN public.members m ON m.id = a.member_id
    LEFT JOIN public.users u ON u.id = m.user_id
    WHERE m.gym_id = ${gymId}
      AND a.check_in >= (${filter.from}::date::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires' AT TIME ZONE 'UTC')
      AND a.check_in < ((${filter.to}::date + 1)::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires' AT TIME ZONE 'UTC')
      AND (${term} = '' OR m.id::text = ${term} OR lower(COALESCE(m.dni, '')) = ${term}
        OR (${allowPartial}::boolean AND (
          strpos(lower(concat_ws(' ', m.first_name, m.last_name)), ${term}) > 0
          OR strpos(lower(COALESCE(m.email, '')), ${term}) > 0
          OR strpos(lower(COALESCE(u.email, '')), ${term}) > 0
        )))
  `;
  const rows = (limit: number, offset: number) => sql`
    SELECT a.id::text AS id, m.id AS member_id, concat_ws(' ', m.first_name, m.last_name) AS name,
      to_char(a.check_in AT TIME ZONE 'UTC' AT TIME ZONE 'America/Argentina/Buenos_Aires', 'DD/MM/YYYY') AS date,
      to_char(a.check_in AT TIME ZONE 'UTC' AT TIME ZONE 'America/Argentina/Buenos_Aires', 'HH24:MI:SS') AS time
    FROM public.attendance a JOIN public.members m ON m.id = a.member_id
    LEFT JOIN public.users u ON u.id = m.user_id
    WHERE m.gym_id = ${gymId}
      AND a.check_in >= (${filter.from}::date::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires' AT TIME ZONE 'UTC')
      AND a.check_in < ((${filter.to}::date + 1)::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires' AT TIME ZONE 'UTC')
      AND (${term} = '' OR m.id::text = ${term} OR lower(COALESCE(m.dni, '')) = ${term}
        OR (${allowPartial}::boolean AND (
          strpos(lower(concat_ws(' ', m.first_name, m.last_name)), ${term}) > 0
          OR strpos(lower(COALESCE(m.email, '')), ${term}) > 0
          OR strpos(lower(COALESCE(u.email, '')), ${term}) > 0
        )))
    ORDER BY a.check_in DESC, a.id DESC LIMIT ${limit} OFFSET ${offset}
  `;
  return { count, rows };
}

function mapAttendanceRows(rows: Record<string, unknown>[]): AttendanceRow[] {
  return rows.map(r => ({ id: String(r.id), memberId: Number(r.member_id), name: String(r.name), date: String(r.date), time: String(r.time) }));
}

export async function getAttendanceHistory(filter: AttendanceFilter, page: number, size: number): Promise<
  { success: true; data: AttendanceHistory } | { success: false; error: string }
> {
  try {
    const gymId = await attendanceGym();
    if (!validAttendanceFilter(filter) || !Number.isSafeInteger(page) || page < 1 || page > 1000000 ||
      !ATTENDANCE_PAGE_SIZES.some(s => s === size)) return { success: false, error: "Filtros inválidos. Elegí un período de hasta 366 días, sin fechas futuras." };
    const today = attendanceToday();
    const q = historyQueries(gymId, filter);
    const [counts, records, stats] = await sql.transaction([
      q.count(), q.rows(size, (page - 1) * size),
      sql`SELECT count(*) AS visits, count(DISTINCT a.member_id) AS unique_members
        FROM public.attendance a JOIN public.members m ON m.id = a.member_id
        WHERE m.gym_id = ${gymId}
          AND a.check_in >= (${today}::date::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires' AT TIME ZONE 'UTC')
          AND a.check_in < ((${today}::date + 1)::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires' AT TIME ZONE 'UTC')`,
    ], { isolationLevel: "RepeatableRead", readOnly: true });
    const total = Number(counts[0]?.total ?? 0);
    return { success: true, data: { rows: mapAttendanceRows(records), total,
      visitsToday: Number(stats[0]?.visits ?? 0), uniqueToday: Number(stats[0]?.unique_members ?? 0), page } };
  } catch (error) {
    console.error("Error al cargar historial de asistencia", error);
    return { success: false, error: "No se pudo cargar el historial de asistencias." };
  }
}

export async function exportAttendanceHistory(filter: AttendanceFilter): Promise<
  { success: true; csv: string; filename: string } | { success: false; error: string }
> {
  try {
    const gymId = await attendanceGym();
    if (!validAttendanceFilter(filter)) return { success: false, error: "Elegí un período válido de hasta 366 días." };
    const rows = await historyQueries(gymId, filter).rows(ATTENDANCE_EXPORT_LIMIT + 1, 0);
    if (rows.length > ATTENDANCE_EXPORT_LIMIT) return { success: false, error: "Hay más de 10.000 ingresos. Reducí el período para exportarlos sin omisiones." };
    return { success: true, csv: attendanceCsv(mapAttendanceRows(rows)), filename: "Kivra-asistencias-" + filter.from + "-" + filter.to + ".csv" };
  } catch (error) {
    console.error("Error exportando asistencias", error);
    return { success: false, error: "No se pudo exportar el historial." };
  }
}
