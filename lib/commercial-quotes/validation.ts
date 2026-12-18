import { argentinaDate, totals, type ExchangeRate, type ModuleOption, type PlanOption, type QuoteInput } from "./model";

function str(value: unknown, max: number, required = false) {
  if (typeof value !== "string") throw new Error("Texto inválido.");
  const v = value.trim();
  if (v.length > max || (required && !v) || /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(v)) throw new Error("Revisá los campos de texto y sus límites.");
  return v;
}
function amount(value: unknown, max: number, min = 0) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max || Math.abs(value * 100 - Math.round(value * 100)) > 1e-6) throw new Error("Revisá los importes (hasta dos decimales).");
  return value;
}
function capacity(value: unknown) {
  if (value === null) return null;
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1 || value > 100000) throw new Error("Cupo inválido.");
  return value;
}
export function validateQuote(raw: QuoteInput, plans: PlanOption[], modules: ModuleOption[], exchange: ExchangeRate) {
  const plan = raw.planId === null ? null : plans.find(p => p.id === raw.planId);
  if (raw.planId !== null && !plan) throw new Error("El plan seleccionado no está disponible.");
  const customer = str(raw.customer, 90, true);
  const email = str(raw.email, 100);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Correo electrónico inválido.");
  if (!Array.isArray(raw.modules) || raw.modules.length > 40 || raw.modules.some(code => typeof code !== "string" || !modules.some(m => m.code === code))) throw new Error("Módulos inválidos.");
  const selected = modules.filter(m => m.essential || raw.modules.includes(m.code));
  if (selected.length > 40) throw new Error("Demasiados módulos en la propuesta.");
  const monthlyUsd = amount(raw.monthlyUsd, 100000, 0.01);
  const setupUsd = amount(raw.setupUsd, 100000);
  if (!Number.isInteger(raw.discount) || raw.discount < 0 || raw.discount > 100) throw new Error("Descuento inválido.");
  if (![7, 15, 30].includes(raw.validity)) throw new Error("Vigencia inválida.");
  amount(exchange.sale, 100000, 0.01);
  const date = exchange.date;
  const today = argentinaDate();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date + "T12:00:00Z").toISOString().slice(0,10) !== date || date > today || (Date.parse(today) - Date.parse(date)) / 86400000 > 7) throw new Error("Usá una cotización reciente y con fecha válida.");
  return {
    customer, email, contact: str(raw.contact, 80), phone: str(raw.phone, 45), city: str(raw.city, 80),
    planId: plan?.id ?? null, planName: plan?.name ?? str(raw.planName, 80, true),
    members: capacity(raw.members), trainers: capacity(raw.trainers),
    modules: selected.map(m => m.code), moduleNames: selected.map(m => m.name),
    monthlyUsd, setupUsd, discount: raw.discount, validity: raw.validity, notes: str(raw.notes, 350),
    exchange, ...totals(monthlyUsd, setupUsd, raw.discount, exchange.sale)
  };
}
