import { getSession } from "@/app/actions";
import { redirect } from "next/navigation";
import { Globe2, ExternalLink } from "lucide-react";
import { LandingMediaManager } from "./LandingMediaManager";

export const dynamic = "force-dynamic";

export default async function PaginaComercialPage() {
  const session = await getSession();

  if (!session) {
    redirect("/login");
  }

  if (
    session.role !== "superadmin" ||
    session.gymId !== null
  ) {
    redirect("/admin");
  }

  return (
    <div className="min-w-0 space-y-6">
      <header className="flex flex-col gap-4 border-b border-border pb-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-widest text-primary">
            Kivra SaaS · Identidad comercial
          </p>

          <h1 className="mt-2 flex items-center gap-3 text-2xl font-bold tracking-tight sm:text-3xl">
            <Globe2 className="size-7 shrink-0 text-primary" />
            Página comercial
          </h1>

          <p className="mt-2 text-sm text-muted-foreground">
            Administrá cómo se presenta Kivra al mundo.
          </p>
        </div>

        <a
          href="/"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-border bg-card px-4 py-2.5 text-sm font-medium transition-colors hover:bg-muted"
        >
          Ver página comercial
          <ExternalLink className="size-4" />
        </a>
      </header>

      <LandingMediaManager />
    </div>
  );
}