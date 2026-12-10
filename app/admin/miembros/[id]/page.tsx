import Link from "next/link";
import { notFound } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ArrowLeft, Mail, CreditCard, Dumbbell } from "lucide-react";
import { getMemberById, getMemberAssignedTrainer } from "@/app/actions";
import { MemberActions } from "./member-actions";

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function DetalleMiembroPage({ params }: PageProps) {
  const { id } = await params;
  const memberId = Number(id);

  if (isNaN(memberId)) {
    notFound();
  }

  const member = await getMemberById(memberId);

  if (!member) {
    notFound();
  }

  const assignedTrainer = await getMemberAssignedTrainer(memberId);

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5">
      {/* Volver */}
      <Button variant="ghost" size="sm" asChild className="gap-2">
        <Link href="/admin/miembros">
          <ArrowLeft className="w-4 h-4" /> Volver a miembros
        </Link>
      </Button>

      {/* Cabecera del Socio */}
      <div className="flex flex-col gap-5 rounded-2xl border bg-gradient-to-br from-card to-muted/30 p-4 sm:p-6">
        <div className="flex min-w-0 items-center gap-4">
          <div className="size-16 sm:size-20 shrink-0 rounded-2xl bg-primary/10 text-primary flex items-center justify-center font-bold text-2xl">
            {member.first_name?.[0]}
            {member.last_name?.[0] ?? ""}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="break-words text-2xl sm:text-3xl font-bold tracking-tight">
                {member.first_name} {member.last_name}
              </h1>
              <Badge
                title="Estado administrativo del miembro; independiente del pago de su membresía."
                variant="outline"
                className={member.status === "active" ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" : member.status === "suspended" ? "border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-400" : "border-red-500/25 bg-red-500/10 text-red-700 dark:text-red-400"}
              >
                {member.status === "active"
                  ? "Activo"
                  : member.status === "suspended"
                  ? "Suspendido"
                  : "Inactivo"}
              </Badge>
            </div>
            <p className="text-sm text-muted-foreground">
              ID de Miembro: #{member.id} · Estado administrativo
            </p>
          </div>
        </div>

        {/* Componente aislado para acciones rápidas */}
        <MemberActions member={member} />
      </div>

      {/* Tarjetas de Información */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
        <Card className="min-w-0 rounded-2xl">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Mail className="w-4 h-4 text-primary" /> Datos de contacto
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex flex-wrap justify-between gap-2 border-b pb-2">
              <span className="text-muted-foreground">Email:</span>
              <span className="min-w-0 break-all font-medium">{member.email || "-"}</span>
            </div>
            <div className="flex flex-wrap justify-between gap-2 border-b pb-2">
              <span className="text-muted-foreground">Teléfono:</span>
              <span className="font-medium">{member.phone || "-"}</span>
            </div>
          </CardContent>
        </Card>

        <Card className="min-w-0 rounded-2xl">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-primary" /> Membresía actual
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex flex-wrap justify-between gap-2 border-b pb-2">
              <span className="text-muted-foreground">Plan:</span>
              <span className="font-bold">
                {member.plan_name ?? "Sin membresía"}
              </span>
            </div>
            {member.plan_name && <div className="flex flex-wrap justify-between gap-2 border-b pb-2"><span className="text-muted-foreground">Estado de pago:</span><Badge variant="outline" className={member.subscription_payment_status === "paid" ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" : member.subscription_payment_status === "pending" ? "border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-400" : "text-muted-foreground"}>{member.subscription_payment_status === "paid" ? "Al día" : member.subscription_payment_status === "pending" ? "Pendiente de pago" : "Sin confirmar"}</Badge></div>}
            <div className="flex flex-wrap justify-between gap-2 border-b pb-2">
              <span className="text-muted-foreground">Inicio:</span>
              <span className="font-medium">
                {member.subscription_start
                  ? new Date(member.subscription_start).toLocaleDateString(
                      "es-AR", { timeZone: "UTC" }
                    )
                  : "-"}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Vencimiento:</span>
              <span className="font-medium">
                {member.subscription_end
                  ? new Date(member.subscription_end).toLocaleDateString(
                      "es-AR", { timeZone: "UTC" }
                    )
                  : "-"}
              </span>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card className="min-w-0 rounded-2xl">
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Dumbbell className="w-4 h-4 text-primary" /> Entrenador asignado
          </CardTitle>
        </CardHeader>
        <CardContent>
          {assignedTrainer ? (
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 font-semibold text-primary">{assignedTrainer.first_name?.[0]}{assignedTrainer.last_name?.[0]}</div>
              <div className="min-w-0 break-words">
                <p className="font-semibold">{assignedTrainer.first_name} {assignedTrainer.last_name}</p>
                <p className="text-sm text-muted-foreground">{assignedTrainer.specialization || "Sin especialización registrada"}</p>
              </div>
              <Badge variant="outline" className={assignedTrainer.is_active ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" : "text-muted-foreground"}>
                {assignedTrainer.is_active ? "Activo" : "Inactivo"}
              </Badge>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              Sin entrenador asignado. Podés asignar uno desde Editar.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
