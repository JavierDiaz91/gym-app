import { getSession } from "@/app/actions";
import { redirect } from "next/navigation";
import { listQuotes, quoteCatalog } from "@/lib/commercial-quotes/store";
import { argentinaDate } from "@/lib/commercial-quotes/model";
import QuotesClient from "./QuotesClient";

export const dynamic = "force-dynamic";
export default async function QuotesPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.role !== "superadmin") redirect("/admin");
  const catalog = await quoteCatalog();
  let quotes;
  try { quotes = await listQuotes(); }
  catch {
    return <section className="mx-auto max-w-6xl rounded-2xl border bg-card p-6">
      <h1 className="text-2xl font-bold">Cotizaciones comerciales</h1>
      <p className="mt-2 text-sm text-muted-foreground">No se pudo acceder al historial. Verificá que la migración comercial esté aplicada en este entorno.</p>
    </section>;
  }
  return <QuotesClient {...catalog} quotes={quotes} today={argentinaDate()} />;
}
