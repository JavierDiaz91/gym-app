export const QUOTE_STATUSES = ["draft", "sent", "accepted", "rejected"] as const;
export type QuoteStatus = typeof QUOTE_STATUSES[number];
export type ExchangeRate = { sale: number; date: string; source: "bna" | "manual"; observedAt: string };
export type PlanOption = { id: number; name: string; maxMembers: number | null; maxTrainers: number | null };
export type ModuleOption = { code: string; name: string; essential: boolean };
export type QuoteInput = {
  customer: string; contact: string; email: string; phone: string; city: string;
  planId: number | null; planName: string; members: number | null; trainers: number | null;
  modules: string[]; monthlyUsd: number; setupUsd: number; discount: number; validity: number;
  notes: string; exchange: ExchangeRate;
};
export type Quote = QuoteInput & {
  id: number; status: QuoteStatus; createdDate: string; validUntil: string;
  moduleNames: string[]; monthlyNetUsd: number; monthlyArs: number; setupArs: number;
};
export const currency = (n: number, code: "ARS" | "USD") => new Intl.NumberFormat("es-AR", { style: "currency", currency: code, currencyDisplay: "code", maximumFractionDigits: 2 }).format(n);
export const argentinaDate = (date = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
export function quoteNumber(id: number, date: string) { return "COT-" + date.slice(0, 4) + "-" + String(id).padStart(5, "0"); }
export function addDays(date: string, days: number) { const d = new Date(date + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); }
export function dateLabel(date: string) { return date.split("-").reverse().join("/"); }
export function totals(monthly: number, setup: number, discount: number, rate: number) {
  const cents = (n: number) => Math.round(n * 100);
  const net = Math.round(cents(monthly) * (100 - discount) / 100);
  const setupCents = cents(setup);
  const rateCents = cents(rate);
  return { monthlyNetUsd: net / 100, monthlyArs: Math.round(net * rateCents / 100) / 100, setupArs: Math.round(setupCents * rateCents / 100) / 100 };
}
export function displayedStatus(q: Quote, today: string) {
  return (q.status === "sent" || q.status === "draft") && q.validUntil < today ? "expired" : q.status;
}
export const statusLabels = { draft: "Borrador", sent: "Enviada", accepted: "Aceptada", rejected: "Rechazada", expired: "Vencida" } as const;
export function allowedTransitions(q: Quote, today: string): QuoteStatus[] {
  if (displayedStatus(q, today) === "expired") return [];
  return q.status === "draft" ? ["sent"] : q.status === "sent" ? ["accepted", "rejected"] : [];
}
