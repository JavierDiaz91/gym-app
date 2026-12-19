export type AttendanceFilter = { from: string; to: string; query: string };
export type AttendanceMember = { id: number; name: string; email: string; dni: string; status: string };
export type AttendanceRow = { id: string; memberId: number; name: string; date: string; time: string };
export type AttendanceHistory = { rows: AttendanceRow[]; total: number; visitsToday: number; uniqueToday: number; page: number };

export const ATTENDANCE_PAGE_SIZES = [10, 25, 50, 100] as const;
export const ATTENDANCE_EXPORT_LIMIT = 10000;
const zone = "America/Argentina/Buenos_Aires";

export function attendanceToday(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const get = (type: string) => parts.find(p => p.type === type)?.value || "";
  return get("year") + "-" + get("month") + "-" + get("day");
}

export function shiftAttendanceDate(date: string, offset: number): string {
  const d = new Date(date + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}

function validDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
export function validAttendanceFilter(filter: unknown): filter is AttendanceFilter {
  if (!filter || typeof filter !== "object") return false;
  const f = filter as Partial<AttendanceFilter>;
  if (!validDate(f.from) || !validDate(f.to) || typeof f.query !== "string" || f.query.length > 120) return false;
  const days = (Date.parse(f.to) - Date.parse(f.from)) / 86400000;
  return days >= 0 && days <= 365 && f.from >= "2000-01-01" && f.to <= attendanceToday();
}

// UTF-8 BOM + semicolon for Excel in es-AR. Prevent spreadsheet formula injection.
export function attendanceCsv(rows: AttendanceRow[]): string {
  const escape = (value: string | number) => {
    let text = String(value);
    if (/^[\s\uFEFF]*[=+@-]/.test(text) || /^[\t\r\n]/.test(text)) text = "'" + text;
    return '"' + text.replace(/"/g, '""') + '"';
  };
  return "\uFEFF" + [["ID de socio", "Socio", "Fecha", "Hora", "Estado"],
    ...rows.map(r => [r.memberId, r.name, r.date, r.time, "Registrado"])]
    .map(row => row.map(escape).join(";")).join("\r\n");
}

// Numeric input identifies a member by exact ID or DNI, never by partial email/name.
export function attendanceSearchTerm(query: string): { term: string; allowPartial: boolean } {
  const term = query.trim().toLowerCase();
  return { term, allowPartial: term !== "" && !/^\d+$/.test(term) };
}
