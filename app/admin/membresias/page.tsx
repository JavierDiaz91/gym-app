"use client";

import { useEffect, useState } from "react";
import { Plus, Search, Layers, CheckCircle, PauseCircle, Users, CalendarDays, CreditCard, Ticket, Pencil, Lock, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel } from "@/components/ui/alert-dialog";
import { getPlansAction, deletePlanAction } from "@/app/actions";
import PlanFormDialog from "../membresias/plan-form-dialog";
import { formatPrice, isTraditional, type Plan } from "../membresias/types";

type Filter = "all" | "active" | "inactive";
export default function MembresiasAdminPage() {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [editor, setEditor] = useState<{ plan: Plan | null } | null>(null);
  const [target, setTarget] = useState<Plan | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [notice, setNotice] = useState("");
  async function loadData() {
    setLoading(true); setError("");
    try {
      const data = await getPlansAction();
      if (!Array.isArray(data)) throw new Error("Invalid response");
      setPlans(data);
    } catch { setError("No se pudieron cargar los planes. Intentá nuevamente."); }
    finally { setLoading(false); }
  }
  useEffect(() => { void loadData(); }, []);
  const active = plans.filter(p => p.is_active).length;
  const filtered = plans.filter(p => (filter === "all" || p.is_active === (filter === "active")) && `${p.name} ${p.description ?? ""}`.toLocaleLowerCase("es-AR").includes(search.trim().toLocaleLowerCase("es-AR")));
  const metrics = [{ label: "Total de planes", value: plans.length, Icon: Layers }, { label: "Planes activos", value: active, Icon: CheckCircle }, { label: "Planes inactivos", value: plans.length - active, Icon: PauseCircle }, { label: "Con clases grupales", value: plans.filter(p => p.includes_classes).length, Icon: Users }];
  async function deactivate() {
    if (!target || !isTraditional(target) || busy) return;
    setBusy(true); setDeleteError(""); setNotice("");
    try {
      const result = await deletePlanAction(target.id);
      if (!result?.success) { setDeleteError(result?.error || "No se pudo desactivar el plan."); return; }
      setTarget(null); setNotice("Plan desactivado correctamente."); await loadData();
    } catch { setDeleteError("No se pudo confirmar la operación. Revisá el listado antes de reintentar."); }
    finally { setBusy(false); }
  }
  function renderPlan(plan: Plan) {
    const traditional = isTraditional(plan);
    const Icon = traditional ? CreditCard : plan.access_mode === "entry_pack" ? Ticket : CalendarDays;
    const duration = traditional ? `${plan.duration_months} ${plan.duration_months === 1 ? "mes" : "meses"}` : plan.duration_days == null ? "Vigencia no informada" : `${plan.duration_days} días`;
    return <Card key={plan.id} className="flex min-w-0 flex-col gap-4 rounded-2xl p-5 shadow-sm">
      <div className="flex items-center justify-between gap-2"><div className="rounded-xl bg-teal-500/10 p-3 text-teal-700 dark:text-teal-300"><Icon className="size-5" /></div><span className={`rounded-full px-3 py-1 text-xs font-medium ${plan.is_active ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : "bg-muted text-muted-foreground"}`}>{plan.is_active ? "Activo" : "Inactivo"}</span></div>
      <div className="min-w-0"><h3 className="break-words text-lg font-semibold">{plan.name}</h3><p className="mt-1 break-words text-sm text-muted-foreground">{plan.description || "Sin descripción"}</p></div>
      <div><p className="break-words text-3xl font-bold tracking-tight tabular-nums">{formatPrice(plan.price)}</p><p className="text-xs text-muted-foreground">Precio del plan</p></div>
      <div className="space-y-3 border-t pt-4 text-sm"><div className="flex items-center gap-2"><CalendarDays className="size-4 shrink-0 text-teal-600" />{duration}</div>{plan.access_mode === "entry_pack" && <div className="flex items-center gap-2"><Ticket className="size-4 shrink-0 text-teal-600" />{plan.max_entries ?? "—"} ingresos</div>}<div className="flex items-center gap-2"><Users className="size-4 shrink-0 text-teal-600" />{plan.includes_classes ? plan.weekly_class_limit ? `${plan.weekly_class_limit} clases por semana` : "Clases sin límite semanal" : "Sin clases grupales"}</div></div>
      <div className="mt-auto border-t pt-4">{traditional ? <div className="flex flex-wrap gap-2"><Button variant="outline" className="flex-1" onClick={() => { setNotice(""); setEditor({plan}); }}><Pencil className="mr-2 size-4" />Editar</Button>{plan.is_active && <Button variant="outline" onClick={() => { setDeleteError(""); setTarget(plan); }}><PauseCircle className="mr-2 size-4" />Desactivar</Button>}</div> : <p className="flex items-center gap-2 text-xs text-muted-foreground"><Lock className="size-4" />Gestión restringida · solo consulta</p>}</div>
    </Card>;
  }
  return <div className="mx-auto max-w-7xl space-y-6 pb-8">
    <header className="flex flex-col gap-4 rounded-2xl border bg-card p-5 sm:flex-row sm:items-center sm:justify-between sm:p-7"><div><p className="text-xs font-semibold tracking-widest text-teal-700 dark:text-teal-300">GESTIÓN COMERCIAL</p><h1 className="mt-2 text-3xl font-bold tracking-tight">Membresías</h1><p className="mt-1 text-sm text-muted-foreground">Administrá los planes y beneficios de tu gimnasio.</p></div><Button onClick={() => { setNotice(""); setEditor({plan:null}); }}><Plus className="mr-2 size-4" />Nuevo plan</Button></header>
    {notice && <p role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-700 dark:text-emerald-300">{notice}</p>}
    {error && <p role="alert" className="rounded-xl border border-red-500/30 p-3 text-sm text-red-700 dark:text-red-300">{error}</p>}
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">{metrics.map(({label,value,Icon}) => <Card key={label} className="gap-2 rounded-xl p-4"><div className="flex items-start justify-between gap-2"><p className="text-xs font-medium text-muted-foreground sm:text-sm">{label}</p><Icon className="size-4 shrink-0 text-teal-600" /></div>{loading ? <Skeleton className="h-8 w-12" /> : <p className="text-2xl font-bold tabular-nums">{error ? "—" : value}</p>}</Card>)}</div>
    <section className="space-y-4"><div className="flex flex-col gap-3 sm:flex-row sm:items-center"><div className="relative flex-1"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input aria-label="Buscar planes" placeholder="Buscar por nombre o descripción..." className="pl-9" value={search} onChange={e => setSearch(e.target.value)} /></div><Button variant="outline" disabled={loading} onClick={() => void loadData()}><RefreshCw className={`mr-2 size-4 ${loading ? "animate-spin" : ""}`} />Actualizar</Button></div><div className="flex flex-wrap gap-2">{([{id:"all",label:"Todos"},{id:"active",label:"Activos"},{id:"inactive",label:"Inactivos"}] as const).map(f => <Button key={f.id} size="sm" variant={filter === f.id ? "default" : "outline"} aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>{f.label}</Button>)}</div>
    {loading ? <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{[1,2,3].map(n => <Skeleton key={n} className="h-72 rounded-2xl" />)}</div> : error ? null : filtered.length === 0 ? <Card className="items-center gap-2 p-8 text-center"><Layers className="mx-auto size-8 text-muted-foreground" /><h2 className="font-semibold">{plans.length ? "No hay coincidencias" : "No se recibieron planes"}</h2><p className="text-sm text-muted-foreground">{plans.length ? "Probá con otros filtros." : "Si esperabas ver planes existentes, actualizá el listado."}</p></Card> : <>{[{title:"Membresías tradicionales",items:filtered.filter(isTraditional)},{title:"Pases flexibles y otras modalidades",items:filtered.filter(p => !isTraditional(p))}].filter(g => g.items.length).map(g => <div key={g.title} className="space-y-3"><h2 className="text-lg font-semibold">{g.title} <span className="text-sm font-normal text-muted-foreground">({g.items.length})</span></h2><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{g.items.map(renderPlan)}</div></div>)}</>}
    </section>
    {editor && <PlanFormDialog plan={editor.plan} onClose={() => setEditor(null)} onSaved={async () => { setEditor(null); setNotice("Plan guardado correctamente."); await loadData(); }} />}
    <AlertDialog open={Boolean(target)} onOpenChange={open => { if (!open && !busy) setTarget(null); }}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>¿Desactivar este plan?</AlertDialogTitle><AlertDialogDescription>El plan «{target?.name}» quedará inactivo. Podés volver a habilitarlo desde la edición del plan tradicional.</AlertDialogDescription></AlertDialogHeader>{deleteError && <p role="alert" className="text-sm text-red-600 dark:text-red-300">{deleteError}</p>}<AlertDialogFooter><AlertDialogCancel disabled={busy}>Cancelar</AlertDialogCancel><Button disabled={busy} onClick={() => void deactivate()}>{busy ? "Desactivando..." : "Desactivar plan"}</Button></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </div>;
}
