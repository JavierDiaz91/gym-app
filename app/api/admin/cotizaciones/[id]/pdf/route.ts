import { getSession } from "@/app/actions";
import { getQuote } from "@/lib/commercial-quotes/store";
import { buildQuotePdf } from "@/lib/commercial-quotes/pdf";
import { quoteNumber } from "@/lib/commercial-quotes/model";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session || session.role !== "superadmin") return new Response("No autorizado", { status: 403, headers: { "Cache-Control": "no-store" } });
  const raw = (await params).id;
  const id = Number(raw);
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(id) || id < 1) return new Response("Cotización no encontrada", { status: 404 });
  const quote = await getQuote(id);
  if (!quote) return new Response("Cotización no encontrada", { status: 404 });
  const pdf = buildQuotePdf(quote);
  return new Response(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": 'attachment; filename="Kivra-'+quoteNumber(id,quote.createdDate)+'.pdf"', "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}
