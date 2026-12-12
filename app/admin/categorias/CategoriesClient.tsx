"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Dumbbell, Target, BarChart3, Users, Plus, Pencil, Save, Loader2, Layers, CheckCircle2, CircleOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { createGymCategory, updateGymCategory, saveGymCategoryPreferences } from "./actions";

type Category = { id: number; dimension: string; slug: string; label: string; global: boolean; enabled: boolean };
const groups = [
  { key: "discipline", label: "Disciplinas", icon: Dumbbell, description: "Tipo de actividad física." },
  { key: "objective", label: "Objetivos", icon: Target, description: "Finalidad del entrenamiento." },
  { key: "level", label: "Niveles", icon: BarChart3, description: "Experiencia o dificultad." },
  { key: "audience", label: "Público", icon: Users, description: "A quién está dirigido." },
] as const;
type Dimension = typeof groups[number]["key"];
const recommended = new Set(["discipline:musculacion", "discipline:funcional", "objective:fuerza", "objective:hipertrofia", "objective:resistencia", "level:principiante", "level:intermedio", "level:avanzado", "audience:todos"]);
const enabledGlobal = (items: Category[]) => items.filter(x => x.global && x.enabled).map(x => x.id);
const same = (a: number[], b: number[]) => a.length === b.length && a.every(id => b.includes(id));

export default function CategoriesClient({ initial, setupError }: { initial: Category[]; setupError: string }) {
  const router = useRouter();
  const [items, setItems] = useState(initial);
  const [selected, setSelected] = useState(() => enabledGlobal(initial));
  const [saved, setSaved] = useState(() => enabledGlobal(initial));
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);
  const [modal, setModal] = useState<"create" | Category | null>(null);
  const [name, setName] = useState("");
  const [dimensions, setDimensions] = useState<Dimension[]>(["discipline"]);
  const [modalError, setModalError] = useState("");
  const dirty = !same(selected, saved);
  const blocked = pending || !!setupError;
  const catalog = items.filter(x => x.global);
  const custom = items.filter(x => !x.global);
  const count = selected.length + custom.filter(x => x.enabled).length;

  useEffect(() => {
    setItems(initial);
    const next = enabledGlobal(initial);
    setSelected(previous => same(previous, saved) ? next : previous.filter(id => initial.some(x => x.global && x.id === id)));
    setSaved(next);
    // Preserve unsaved selections when server props refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial]);

  function save() {
    if (blocked || !dirty) return;
    const ids = [...selected];
    setMessage(null);
    start(async () => {
      try {
        const result = await saveGymCategoryPreferences(ids);
        if (result.error) { setMessage({ error: true, text: result.error }); return; }
        setSaved(ids);
        setItems(old => old.map(x => x.global ? { ...x, enabled: ids.includes(x.id) } : x));
        setMessage({ error: false, text: "Configuración guardada correctamente." });
        router.refresh();
      } catch { setMessage({ error: true, text: "No se pudo guardar la configuración." }); }
    });
  }

  function openModal(item: "create" | Category) {
    if (blocked || dirty) return;
    setName(item === "create" ? "" : item.label);
    setDimensions(["discipline"]);
    setModalError("");
    setModal(item);
  }

  function submitModal() {
    if (!modal || blocked || dirty) return;
    const clean = name.trim();
    if (clean.length < 2 || clean.length > 80) { setModalError("El nombre debe tener entre 2 y 80 caracteres."); return; }
    if (modal === "create" && !dimensions.length) { setModalError("Seleccioná al menos un grupo."); return; }
    const current = modal;
    setModalError("");
    start(async () => {
      try {
        const result = current === "create" ? await createGymCategory(dimensions, clean) : await updateGymCategory(current.id, current.enabled, clean);
        if (result.error) { setModalError(result.error); return; }
        if (current !== "create") setItems(old => old.map(x => x.id === current.id ? { ...x, label: clean } : x));
        setModal(null);
        setMessage({ error: false, text: current === "create" ? "Categorías creadas correctamente." : "Categoría actualizada correctamente." });
        router.refresh();
      } catch { setModalError("No se pudo guardar la categoría."); }
    });
  }

  function toggleCustom(item: Category) {
    if (blocked || dirty) return;
    start(async () => {
      try {
        const result = await updateGymCategory(item.id, !item.enabled);
        if (result.error) { setMessage({ error: true, text: result.error }); return; }
        setItems(old => old.map(x => x.id === item.id ? { ...x, enabled: !item.enabled } : x));
        setMessage({ error: false, text: "Categoría actualizada correctamente." });
        router.refresh();
      } catch { setMessage({ error: true, text: "No se pudo actualizar la categoría." }); }
    });
  }

  return <div className="space-y-5">
    <section className="rounded-2xl border bg-card p-5 sm:p-6">
      <p className="text-xs font-semibold uppercase tracking-widest text-primary">Gestión deportiva</p>
      <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl" style={{ fontFamily: "var(--font-heading)" }}>Categorías deportivas</h1>
      <p className="mt-1 text-sm text-muted-foreground">Elegí las categorías que podrán utilizar los entrenadores de tu gimnasio.</p>
    </section>
    {setupError ? <p role="alert" className="rounded-xl border p-4 text-destructive">{setupError}</p> : <>
      <div className="grid grid-cols-3 gap-2 sm:gap-4">
        {[{ label: "Disponibles", value: items.length, icon: Layers }, { label: "Marcadas", value: count, icon: CheckCircle2 }, { label: "Sin marcar", value: items.length - count, icon: CircleOff }].map(stat => <Card key={stat.label} className="rounded-2xl"><CardContent className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:p-5"><stat.icon className="h-5 w-5 shrink-0 text-primary"/><div className="min-w-0"><p className="break-words text-xs text-muted-foreground">{stat.label}</p><p className="text-2xl font-bold tabular-nums">{stat.value}</p></div></CardContent></Card>)}
      </div>
      {message && <p role={message.error ? "alert" : "status"} className={`rounded-xl border p-3 text-sm ${message.error ? "text-destructive" : "text-emerald-700 dark:text-emerald-400"}`}>{message.text}</p>}
      <Card className="rounded-2xl"><CardContent className="space-y-4 p-4 sm:p-6">
        <div><h2 className="text-lg font-semibold">Catálogo general de Kivra</h2><p className="text-sm text-muted-foreground">Marcá las opciones que necesitás y guardá la configuración.</p></div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" disabled={blocked} onClick={() => setSelected(catalog.filter(x => recommended.has(`${x.dimension}:${x.slug}`)).map(x => x.id))}>Configuración recomendada</Button>
          <Button type="button" variant="outline" size="sm" disabled={blocked} onClick={() => setSelected(catalog.map(x => x.id))}>Habilitar todas</Button>
          <Button type="button" variant="ghost" size="sm" disabled={blocked} onClick={() => setSelected([])}>Desmarcar todas</Button>
        </div>
        <div className="grid gap-4 md:grid-cols-2 items-start">
          {groups.map(group => {
            const options = catalog.filter(x => x.dimension === group.key);
            const active = options.filter(x => selected.includes(x.id)).length;
            return <section key={group.key} className="rounded-xl border p-3 sm:p-4">
              <div className="flex items-center gap-3 border-b pb-3"><div className="rounded-lg bg-primary/10 p-2 text-primary"><group.icon className="h-5 w-5"/></div><div className="min-w-0 flex-1"><h3 className="font-semibold">{group.label}</h3><p className="text-xs text-muted-foreground">{group.description}</p></div><span className="text-xs tabular-nums text-muted-foreground">{active}/{options.length}</span></div>
              <div className="mt-2 grid gap-1">{options.map(item => <label key={item.id} className={`flex min-h-10 cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-sm ${selected.includes(item.id) ? "bg-primary/10" : "hover:bg-muted"}`}><input type="checkbox" className="h-4 w-4 shrink-0 accent-primary" checked={selected.includes(item.id)} disabled={blocked} onChange={e => { const checked = e.target.checked; setSelected(old => checked ? [...old, item.id] : old.filter(id => id !== item.id)); }}/><span className="min-w-0 break-words">{item.label}</span></label>)}{!options.length && <p className="p-2 text-sm text-muted-foreground">Sin opciones disponibles.</p>}</div>
            </section>;
          })}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4"><p className="text-sm text-muted-foreground">{dirty ? "Tenés cambios sin guardar." : "Sin cambios pendientes."}</p><div className="flex flex-wrap gap-2"><Button type="button" variant="outline" disabled={blocked || !dirty} onClick={() => setSelected([...saved])}>Descartar cambios</Button><Button type="button" disabled={blocked || !dirty} onClick={save}>{pending ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : <Save className="mr-2 h-4 w-4"/>}Guardar configuración</Button></div></div>
      </CardContent></Card>
      <Card className="rounded-2xl"><CardContent className="space-y-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-semibold">Categorías personalizadas</h2><p className="text-sm text-muted-foreground">Opciones propias de tu gimnasio.</p></div><Button type="button" variant="outline" disabled={blocked || dirty} onClick={() => openModal("create")}><Plus className="mr-2 h-4 w-4"/>Nueva categoría</Button></div>
        {dirty && <p className="text-xs text-muted-foreground">Guardá o descartá los cambios del catálogo antes de editar categorías propias.</p>}
        {!custom.length && <p className="text-sm text-muted-foreground">Todavía no hay categorías personalizadas.</p>}
        {custom.map(item => <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3"><div className="min-w-0 flex-1"><p className="break-words font-medium">{item.label}</p><p className="text-xs text-muted-foreground">{groups.find(g => g.key === item.dimension)?.label ?? item.dimension}</p></div><label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-primary" checked={item.enabled} disabled={blocked || dirty} onChange={() => toggleCustom(item)}/>{item.enabled ? "Habilitada" : "Deshabilitada"}</label><Button type="button" variant="ghost" size="sm" disabled={blocked || dirty} onClick={() => openModal(item)}><Pencil className="mr-1 h-4 w-4"/>Editar</Button></div>)}
      </CardContent></Card>
    </>}
    <Dialog open={modal !== null} onOpenChange={open => { if (!open && !pending) setModal(null); }}>
      <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto"><DialogHeader><DialogTitle>{modal === "create" ? "Nueva categoría personalizada" : "Editar categoría"}</DialogTitle><DialogDescription>{modal === "create" ? "Escribí el nombre una sola vez y elegí los grupos." : "Modificá el nombre de la categoría propia."}</DialogDescription></DialogHeader>
        <form className="space-y-4" onSubmit={e => { e.preventDefault(); submitModal(); }}><div className="space-y-2"><label htmlFor="category-name" className="text-sm font-medium">Nombre</label><Input id="category-name" value={name} onChange={e => setName(e.target.value)} maxLength={80} disabled={blocked} placeholder="Ej.: Entrenamiento adaptado"/></div>
          {modal === "create" && <fieldset className="space-y-2"><legend className="mb-2 text-sm font-medium">Grupos</legend>{groups.map(group => <label key={group.key} className="flex items-center gap-3 rounded-lg border p-3 text-sm"><input type="checkbox" className="h-4 w-4 accent-primary" checked={dimensions.includes(group.key)} disabled={blocked} onChange={e => { const checked = e.target.checked; setDimensions(old => checked ? [...old, group.key] : old.filter(x => x !== group.key)); }}/>{group.label}</label>)}<p className="text-xs text-muted-foreground">Se creará una categoría en cada grupo seleccionado.</p></fieldset>}
          {modalError && <p role="alert" className="text-sm text-destructive">{modalError}</p>}
          <DialogFooter><Button type="button" variant="outline" disabled={pending} onClick={() => setModal(null)}>Cancelar</Button><Button type="submit" disabled={blocked || name.trim().length < 2 || (modal === "create" && !dimensions.length)}>{pending && <Loader2 className="mr-2 h-4 w-4 animate-spin"/>}Guardar</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  </div>;
}
