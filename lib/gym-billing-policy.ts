// Draft policy model. Never use this simulator as an authorization to collect money.
export type BillingMode = "rolling" | "calendar_full" | "calendar_prorated";
export type SurchargeMode = "none" | "fixed" | "daily" | "percent";
export type BillingPolicy = {
  billingMode: BillingMode;
  dueDay: number;
  graceDays: number;
  surchargeMode: SurchargeMode;
  surchargeCents: number;
  rateBasisPoints: number;
  capCents: number;
};
export const DEFAULT_BILLING_POLICY: BillingPolicy = {
  billingMode: "rolling", dueDay: 1, graceDays: 0, surchargeMode: "none",
  surchargeCents: 0, rateBasisPoints: 0, capCents: 0,
};
export const MAX_MONEY_CENTS = 10_000_000_000;
const MODES = ["rolling", "calendar_full", "calendar_prorated"] as const;
const SURCHARGES = ["none", "fixed", "daily", "percent"] as const;
function integer(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max;
}

export function validateBillingPolicy(value: unknown): BillingPolicy {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Política inválida.");
  const v = value as Record<string, unknown>;
  if (!MODES.includes(v.billingMode as BillingMode) || !SURCHARGES.includes(v.surchargeMode as SurchargeMode)
    || !integer(v.dueDay, 1, 31) || !integer(v.graceDays, 0, 31)
    || !integer(v.surchargeCents, 0, MAX_MONEY_CENTS)
    || !integer(v.rateBasisPoints, 0, 10_000)
    || !integer(v.capCents, 0, MAX_MONEY_CENTS)) throw new Error("Revisá los parámetros de facturación y recargos.");
  if (v.billingMode === "rolling" && v.dueDay !== 1) throw new Error("La modalidad desde el alta no admite un día fijo.");
  const mode = v.surchargeMode as SurchargeMode;
  if (mode === "none" && (v.surchargeCents !== 0 || v.rateBasisPoints !== 0 || v.capCents !== 0 || v.graceDays !== 0))
    throw new Error("Sin recargo, sus parámetros deben quedar en cero.");
  if (mode !== "none" && v.capCents === 0) throw new Error("Definí un recargo máximo mayor a cero.");
  if ((mode === "fixed" || mode === "daily") && (v.surchargeCents === 0 || v.rateBasisPoints !== 0 || v.capCents < v.surchargeCents))
    throw new Error("El importe debe ser positivo y no superar el tope.");
  if (mode === "percent" && (v.rateBasisPoints === 0 || v.surchargeCents !== 0))
    throw new Error("Ingresá un porcentaje mayor a cero y de hasta 100%.");
  return {
    billingMode: v.billingMode as BillingMode, dueDay: v.dueDay, graceDays: v.graceDays,
    surchargeMode: mode, surchargeCents: v.surchargeCents,
    rateBasisPoints: v.rateBasisPoints, capCents: v.capCents,
  };
}

const DAY_MS = 86_400_000;
function parseDate(value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number(value.slice(0, 4)) < 1900 || Number(value.slice(0, 4)) > 9998)
    throw new Error("Ingresá una fecha válida.");
  const date = new Date(value + "T00:00:00Z");
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new Error("Ingresá una fecha válida.");
  return date;
}
function iso(date: Date) { return date.toISOString().slice(0, 10); }
function dayDiff(a: Date, b: Date) { return Math.round((a.getTime() - b.getTime()) / DAY_MS); }
function monthEnd(year: number, month: number) { return new Date(Date.UTC(year, month + 1, 0)).getUTCDate(); }
function roundedRatio(n: bigint, d: bigint) { return Number((n * BigInt(2) + d) / (d * BigInt(2))); }

export function argentinaBillingDate(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const part = (type: string) => parts.find(p => p.type === type)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

/**
 * Simulates ONE new monthly membership, not an existing debt or a payment quote.
 * Period end is exclusive. Calendar first payment is due no earlier than start.
 * Calendar month is always the month of start, not an automatic renewal.
 */
export function simulateBillingPolicy(input: BillingPolicy, planCents: number, startDate: string, paymentDate: string) {
  const p = validateBillingPolicy(input);
  if (!integer(planCents, 1, MAX_MONEY_CENTS)) throw new Error("Ingresá un valor de cuota válido.");
  const start = parseDate(startDate);
  const paid = parseDate(paymentDate);
  if (paid < start) throw new Error("El pago no puede ser anterior al inicio de la membresía.");
  const year = start.getUTCFullYear(), month = start.getUTCMonth(), day = start.getUTCDate();
  const monthDays = monthEnd(year, month);
  const end = p.billingMode === "rolling"
    ? new Date(Date.UTC(year, month + 1, Math.min(day, monthEnd(year, month + 1))))
    : new Date(Date.UTC(year, month + 1, 1));
  const configuredDue = new Date(Date.UTC(year, month, Math.min(p.dueDay, monthDays)));
  const due = p.billingMode === "rolling" || configuredDue < start ? start : configuredDue;
  const periodDays = dayDiff(end, start);
  const principalCents = p.billingMode === "calendar_prorated"
    ? roundedRatio(BigInt(planCents) * BigInt(periodDays), BigInt(monthDays)) : planCents;
  const lateDays = Math.max(0, dayDiff(paid, due));
  const chargeableDays = Math.max(0, lateDays - p.graceDays);
  let surchargeCents = 0;
  if (chargeableDays && p.surchargeMode !== "none") {
    const cap = BigInt(p.capCents);
    const raw = p.surchargeMode === "percent"
      ? BigInt(roundedRatio(BigInt(principalCents) * BigInt(p.rateBasisPoints), BigInt(10_000)))
      : BigInt(p.surchargeCents) * BigInt(p.surchargeMode === "daily" ? chargeableDays : 1);
    surchargeCents = Number(raw > cap ? cap : raw);
  }
  return {
    startDate, endDate: iso(end), dueDate: iso(due), periodDays, lateDays, chargeableDays,
    principalCents, surchargeCents, totalCents: principalCents + surchargeCents,
    afterPeriod: paid >= end,
  };
}
