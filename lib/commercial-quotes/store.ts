import "server-only";
import { sql } from "@/lib/db";
import type { ModuleOption, PlanOption, Quote, QuoteStatus } from "./model";

export async function quoteCatalog() {
  const [plans, modules] = await Promise.all([
    sql`SELECT id, name, max_members, max_trainers FROM public.saas_plans WHERE status = 'active' ORDER BY name`,
    sql`SELECT code, name, is_essential FROM public.saas_modules ORDER BY sort_order, code`
  ]);
  return {
    plans: plans.map(p => ({ id: Number(p.id), name: String(p.name), maxMembers: p.max_members == null ? null : Number(p.max_members), maxTrainers: p.max_trainers == null ? null : Number(p.max_trainers) })) as PlanOption[],
    modules: modules.map(m => ({ code: String(m.code), name: String(m.name), essential: m.is_essential === true })) as ModuleOption[]
  };
}
function mapQuote(row: Record<string, unknown>): Quote {
  return { ...(row.snapshot as Omit<Quote, "id" | "status" | "createdDate" | "validUntil">), id: Number(row.id), status: row.status as QuoteStatus, createdDate: String(row.created_date), validUntil: String(row.valid_until) };
}
export async function listQuotes(): Promise<Quote[]> {
  const rows = await sql`SELECT id, status, created_date::text, valid_until::text, snapshot FROM public.saas_quotes ORDER BY id DESC LIMIT 200`;
  return rows.map(mapQuote);
}
export async function getQuote(id: number): Promise<Quote | null> {
  const [row] = await sql`SELECT id, status, created_date::text, valid_until::text, snapshot FROM public.saas_quotes WHERE id = ${id}`;
  return row ? mapQuote(row) : null;
}
