export const ARGENTINA_TIME_ZONE =
  "America/Argentina/Buenos_Aires";

type DateInput = string | Date | null | undefined;

function parseInstant(value: DateInput): Date | null {
  if (!value) return null;

  if (typeof value === "string") {
    // Un instante debe incluir una zona horaria explícita.
    if (!/(?:Z|[+-]\d{2}:?\d{2})$/i.test(value)) {
      return null;
    }
  }

  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatArgentinaDateTime(
  value: DateInput,
  includeSeconds = false
): string {
  const date = parseInstant(value);

  if (!date) return "—";

  return new Intl.DateTimeFormat("es-AR", {
    timeZone: ARGENTINA_TIME_ZONE,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    ...(includeSeconds ? { second: "2-digit" } : {}),
    hourCycle: "h23",
  }).format(date);
}

export function formatArgentinaDate(
  value: DateInput
): string {
  const date = parseInstant(value);

  if (!date) return "—";

  return new Intl.DateTimeFormat("es-AR", {
    timeZone: ARGENTINA_TIME_ZONE,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
}

export function formatArgentinaTime(
  value: DateInput,
  includeSeconds = false
): string {
  const date = parseInstant(value);

  if (!date) return "—";

  return new Intl.DateTimeFormat("es-AR", {
    timeZone: ARGENTINA_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    ...(includeSeconds ? { second: "2-digit" } : {}),
    hourCycle: "h23",
  }).format(date);
}

export function formatCalendarDate(
  value: string | null | undefined
): string {
  if (!value) return "—";

  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return "—";
  }

  const date = new Date(`${value}T00:00:00Z`);

  if (
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  ) {
    return "—";
  }

  const [year, month, day] = value.split("-");

  return `${day}/${month}/${year}`;
}

export function getArgentinaToday(
  now: Date = new Date()
): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: ARGENTINA_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);

  const year = parts.find(p => p.type === "year")?.value;
  const month = parts.find(p => p.type === "month")?.value;
  const day = parts.find(p => p.type === "day")?.value;

  return `${year}-${month}-${day}`;
}