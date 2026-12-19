import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarDays, CreditCard, Dumbbell, User, Phone, HeartPulse, Shield } from "lucide-react";
import type { ReactNode } from "react";
import { getMemberById, getMemberAssignedTrainer } from "@/app/actions";
import { MemberActions } from "./member-actions";
import { getMemberMembershipOverview, membershipPaymentLabel } from "@/lib/member-membership-overview";

function dateLabel(value?: string | null) {
  if (!value) return "Sin completar";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Sin completar" : date.toLocaleDateString("es-AR", { timeZone: "UTC" });
}
function Field({ label, value }: { label: string; value?: string | null }) {
  return <div className="min-w-0 border-b border-border/60 pb-3 last:border-0 last:pb-0"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 break-words text-sm font-medium">{value || <span className="font-normal text-muted-foreground">Sin completar</span>}</dd></div>;
}
function Panel({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) {
  return <section className="min-w-0 rounded-2xl border bg-card p-5 shadow-sm"><h2 className="mb-5 flex items-center gap-2 text-base font-semibold"><span className="rounded-lg bg-primary/10 p-2 text-primary">{icon}</span>{title}</h2>{children}</section>;
}
export default async function DetalleMiembroPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const memberId = Number(id);
  if (!Number.isSafeInteger(memberId) || memberId <= 0) notFound();
  const member = await getMemberById(memberId);
  if (!member) notFound();
  const trainer = await getMemberAssignedTrainer(memberId);
  const trainerName = trainer ? `${trainer.first_name} ${trainer.last_name}` : "Sin asignar";
  const status = member.status === "active" ? "Activo" : member.status === "suspended" ? "Suspendido" : "Inactivo";
  const { kind, period, upcoming } = getMemberMembershipOverview(member);
  const payment = period
    ? kind === "current" && period.payment_status === "paid"
      ? "Al día"
      : membershipPaymentLabel(period.payment_status)
    : "Sin membresía";
  const paymentColor = period?.payment_status === "paid"
    ? "text-emerald-700 dark:text-emerald-400"
    : period?.payment_status === "pending"
      ? "text-amber-700 dark:text-amber-400"
      : "text-foreground";
  const membershipStatus = kind === "expired" ? "Vencida"
    : kind === "scheduled" ? "Programada"
    : kind === "current" ? (period?.payment_status === "paid" ? "Vigente" : "Pendiente de confirmar pago")
    : "Sin membresía";
  const membershipTitle = kind === "expired" ? "Última membresía"
    : kind === "scheduled" ? "Próxima membresía" : "Membresía actual";
  return <div className="mx-auto w-full max-w-6xl space-y-5">
    <Link href="/admin/miembros" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4"/> Volver a miembros</Link>
    <section className="rounded-2xl border bg-gradient-to-br from-card to-primary/5 p-5 sm:p-7">
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex size-20 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-3xl font-bold text-primary">{member.first_name?.[0]}{member.last_name?.[0]}</div>
        <div className="min-w-0 flex-1"><p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Legajo digital · #{member.id}</p><h1 className="mt-1 break-words text-2xl font-bold tracking-tight sm:text-3xl">{member.first_name} {member.last_name}</h1><span className={`mt-2 inline-flex rounded-full border px-2.5 py-1 text-xs font-medium ${member.status === "active" ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" : "border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-400"}`}>{status} · Estado administrativo</span></div>
      </div>
      <div className="mt-5 border-t pt-4"><MemberActions member={member}/></div>
    </section>
    <div className="grid gap-3 sm:grid-cols-3">
      {[
        { label: kind === "expired" ? "Último estado de pago" : kind === "scheduled" ? "Pago de próxima membresía" : "Estado de pago", value: payment, icon: <CreditCard className="size-5"/>, color: paymentColor },
        { label: kind === "scheduled" ? "Inicio programado" : "Vencimiento", value: kind === "scheduled" ? dateLabel(period?.start_date) : period?.end_date ? dateLabel(period.end_date) : "Sin membresía vigente", icon: <CalendarDays className="size-5"/>, color: kind === "expired" ? "text-red-700 dark:text-red-400" : "" },
        { label: "Entrenador", value: trainerName, icon: <Dumbbell className="size-5"/>, color: "" },
      ].map(item => <div key={item.label} className="min-w-0 rounded-2xl border bg-card p-4"><div className="mb-3 text-primary">{item.icon}</div><p className="text-xs text-muted-foreground">{item.label}</p><p className={`mt-1 break-words text-lg font-semibold ${item.color}`}>{item.value}</p></div>)}
    </div>
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel title="Datos personales" icon={<User className="size-4"/>}><dl className="grid gap-4 sm:grid-cols-2"><Field label="Nombre" value={member.first_name}/><Field label="Apellido" value={member.last_name}/><Field label="DNI" value={member.dni}/><Field label="Fecha de nacimiento" value={dateLabel(member.date_of_birth)}/><Field label="Género" value={member.gender}/><Field label="Fecha de alta" value={dateLabel(member.join_date)}/></dl></Panel>
      <Panel title={membershipTitle} icon={<CreditCard className="size-4"/>}>
        <dl className="space-y-3">
          <Field label="Plan" value={period?.plan_name || "Sin membresía"}/>
          <div className="border-b border-border/60 pb-3">
            <dt className="text-xs text-muted-foreground">Estado de membresía</dt>
            <dd className={`mt-1 text-sm font-medium ${kind === "expired" ? "text-red-700 dark:text-red-400" : kind === "scheduled" ? "text-primary" : kind === "current" ? paymentColor : "text-muted-foreground"}`}>{membershipStatus}</dd>
          </div>
          <Field label="Estado de pago" value={payment}/>
          <Field label="Inicio" value={period?.start_date ? dateLabel(period.start_date) : "No aplica"}/>
          <Field label="Vencimiento" value={period?.end_date ? dateLabel(period.end_date) : "No aplica"}/>
        </dl>
        {kind === "expired" && <p className="mt-4 text-xs text-muted-foreground">El socio no tiene un período vigente. El pago mostrado corresponde a la última membresía.</p>}
      </Panel>
      <Panel title="Datos de contacto" icon={<Phone className="size-4"/>}><dl className="space-y-3"><Field label="Correo electrónico" value={member.email}/><Field label="Teléfono" value={member.phone}/><Field label="Domicilio" value={member.address}/></dl></Panel>
      <Panel title="Contacto de emergencia" icon={<HeartPulse className="size-4"/>}><dl className="space-y-3"><Field label="Persona de contacto" value={member.emergency_contact}/><Field label="Teléfono de emergencia" value={member.emergency_phone}/></dl></Panel>
    </div>
    {upcoming && kind !== "scheduled" && (
      <Panel title="Renovación programada" icon={<CalendarDays className="size-4"/>}>
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Plan" value={upcoming.plan_name}/>
          <Field label="Estado de pago" value={membershipPaymentLabel(upcoming.payment_status)}/>
          <Field label="Inicio" value={dateLabel(upcoming.start_date)}/>
          <Field label="Vencimiento" value={dateLabel(upcoming.end_date)}/>
        </dl>
      </Panel>
    )}
    <Panel title="Entrenador asignado" icon={<Dumbbell className="size-4"/>}>{trainer ? <dl className="grid gap-4 sm:grid-cols-3"><Field label="Nombre" value={trainerName}/><Field label="Especialidad" value={trainer.specialization}/><Field label="Estado" value={trainer.is_active ? "Activo" : "Inactivo"}/></dl> : <p className="text-sm text-muted-foreground">Sin entrenador asignado. Podés asignar uno desde Editar ficha.</p>}</Panel>
    <section className="rounded-2xl border border-destructive/25 bg-card p-5"><h2 className="flex items-center gap-2 font-semibold"><Shield className="size-4"/> Gestión administrativa</h2><p className="mb-4 mt-2 text-sm text-muted-foreground">Administrá el estado del alumno. Estas acciones son independientes del pago de su membresía.</p><MemberActions member={member} section="administrative"/></section>
  </div>;
}
