import { getMembers } from "@/app/actions";
import { MembersTable } from "@/components/member/MembersTable";
import { Button } from "@/components/ui/button";
import { Plus, ClipboardList } from "lucide-react";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function MiembrosPage() {
  const members = await getMembers();
  return (
    <div className="min-w-0 space-y-5 sm:space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border bg-gradient-to-br from-card to-muted/30 p-4 sm:p-6">
        <div className="min-w-0 space-y-1">
          <p className="text-xs font-semibold tracking-widest text-primary">GESTIÓN DEL GIMNASIO</p>
          <h1 className="text-3xl font-bold tracking-tight">Miembros</h1>
          <p className="text-sm text-muted-foreground">Administrá los miembros de tu gimnasio.</p>
        </div>
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          <Button asChild variant="outline" className="flex-1 sm:flex-none"><Link href="/admin/solicitudes-planes"><ClipboardList className="size-4" /> Solicitudes de planes</Link></Button>
          <Button asChild className="flex-1 sm:flex-none"><Link href="/admin/miembros/nuevo"><Plus className="size-4" /> Nuevo miembro</Link></Button>
        </div>
      </header>
      <MembersTable members={members} />
    </div>
  );
}
