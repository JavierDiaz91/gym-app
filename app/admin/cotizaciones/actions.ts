"use server";

import { getSession } from "@/app/actions";
import { sql } from "@/lib/db";
import { revalidatePath } from "next/cache";
import { addDays, argentinaDate, allowedTransitions, type ExchangeRate, type QuoteInput, type QuoteStatus } from "@/lib/commercial-quotes/model";
import { fetchBnaRate } from "@/lib/commercial-quotes/rate";
import { getQuote, quoteCatalog } from "@/lib/commercial-quotes/store";
import { validateQuote } from "@/lib/commercial-quotes/validation";

async function actor() {
  const session = await getSession();
  if (!session || session.role !== "superadmin") throw new Error("No autorizado.");
  return session;
}
export async function getQuoteRateAction() {
  try {
    await actor();
    return { ok: true as const, exchange: await fetchBnaRate() };
  } catch {
    return { ok: false as const, error: "No se pudo consultar Banco Nación. Podés verificar la cotización oficial e ingresarla manualmente." };
  }
}
export async function createQuoteAction(raw: QuoteInput) {
  try {
    const user = await actor();
    if (!raw?.exchange || !["bna", "manual"].includes(raw.exchange.source)) return { ok: false as const, error: "Seleccioná la fuente de cotización." };
    let exchange: ExchangeRate;
    if (raw.exchange.source === "bna") {
      try { exchange = await fetchBnaRate(); }
      catch { return { ok: false as const, error: "No se pudo verificar la cotización BNA. Actualizala o ingresala manualmente desde el sitio oficial." }; }
      if (exchange.sale !== raw.exchange.sale || exchange.date !== raw.exchange.date) return { ok: false as const, error: "La cotización cambió. Actualizala y revisá los importes antes de guardar." };
    } else {
      exchange = { sale: raw.exchange.sale, date: raw.exchange.date, source: "manual", observedAt: new Date().toISOString() };
    }
    const { plans, modules } = await quoteCatalog();
    let snapshot;
    try { snapshot = validateQuote(raw, plans, modules, exchange); }
    catch (error) { return { ok: false as const, error: error instanceof Error ? error.message : "Datos inválidos." }; }
    const today = argentinaDate();
    const validUntil = addDays(today, raw.validity);
    const [row] = await sql`INSERT INTO public.saas_quotes (created_by, created_date, valid_until, snapshot) VALUES (${user.id}, ${today}::date, ${validUntil}::date, ${JSON.stringify(snapshot)}::jsonb) RETURNING id`;
    revalidatePath("/admin/cotizaciones");
    return { ok: true as const, id: Number(row.id) };
  } catch (error) {
    console.error("[commercial-quotes] create failed", error instanceof Error ? error.name : "UnknownError");
    return { ok: false as const, error: "No se pudo guardar. Verificá la sesión y que la migración esté aplicada." };
  }
}
export async function changeQuoteStatusAction(id: number, next: QuoteStatus) {
  try {
    const user = await actor();
    if (!Number.isSafeInteger(id) || id <= 0) throw new Error("ID inválido.");
    const quote = await getQuote(id);
    const today = argentinaDate();
    if (!quote || !allowedTransitions(quote, today).includes(next)) return { ok: false as const, error: "La transición no está disponible." };
    const rows = await sql`UPDATE public.saas_quotes SET status = ${next}, status_updated_at = now(), status_updated_by = ${user.id} WHERE id = ${id} AND status = ${quote.status} AND valid_until >= ${today}::date RETURNING id`;
    if (rows.length !== 1) return { ok: false as const, error: "La cotización cambió. Actualizá la página." };
    revalidatePath("/admin/cotizaciones");
    return { ok: true as const };
  } catch { return { ok: false as const, error: "No se pudo actualizar el estado." }; }
}
