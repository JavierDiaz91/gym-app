"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ArrowRight, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, Copy, Dumbbell, Plus, Search, Save, Trash2 } from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { saveTrainingPlanDraft, publishTrainingPlan, duplicateTrainingPlan, assignTrainingPlan, type PlanDraft, type PlanDay, type PlanBlock, type PlanItem, type CircuitWeek, type Prescription } from "../actions";

type Plan = { id: number; title: string; durationWeeks: number; status: string; draft: PlanDraft };
const field = "w-full min-w-0 rounded-xl border border-border bg-background px-3 py-2.5 text-base outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:opacity-70 sm:text-sm";
const button = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border bg-background/50 px-3 py-2 text-sm font-medium transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50";
const primary = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50";
const suggestedSections = (): PlanBlock[] => [
  { title: "Entrada en calor", type: "warmup", items: [] },
  { title: "Entrenamiento principal", type: "main", items: [] },
  { title: "Trabajo final", type: "custom", items: [] },
];
const blank = (weeks: number): PlanItem => ({
  key: "item-" + crypto.randomUUID(), title: "", imageUrl: "", instructions: "",
  prescriptions: Array.from({ length: weeks }, () => ({ sets: 3, reps: "10", restSeconds: 60 }))
});

type ProgressScope = "all" | "main";
const numeric = (value: unknown): number | null => {
  if (value === undefined || value === null || String(value).trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};
const bounded = (value: number, minimum: number, maximum: number) => Math.min(maximum, Math.max(minimum, value));
function transformWeeks(draft: PlanDraft, fromWeek: number, toWeeks: number[], transform: (rx: Prescription, targetWeek: number) => Prescription, scope: ProgressScope): PlanDraft {
  return { days: draft.days.map(day => ({ ...day, blocks: day.blocks.map(block => ({
    ...block, items: block.items.map(item => {
      if (scope === "main" && block.type !== "main") return item;
      const prescriptions = [...item.prescriptions];
      const source = prescriptions[fromWeek] || {};
      for (const targetWeek of toWeeks) prescriptions[targetWeek] = transform({ ...source }, targetWeek);
      return { ...item, prescriptions };
    })
  })) })) };
}

export default function PlanEditor({ plan, members, exercises }: { plan: Plan; members: { id: number; name: string }[]; exercises: { id: number; name: string; imageUrl: string; instructions: string }[] }) {
  const router = useRouter();
  const [draft, setDraft] = useState<PlanDraft>(() => plan.status === "draft" && (!plan.draft?.days || plan.draft.days.length === 0) ? { days: [{ title: "Día 1", modality: "strength", blocks: suggestedSections() }] } : (plan.draft || { days: [] }));
  const [week, setWeek] = useState(0);
  const [selectedDay, setSelectedDay] = useState(0);
  const [memberId, setMemberId] = useState(0);
  const [picker, setPicker] = useState<{ di: number; bi: number } | null>(null);
  const [exerciseSearch, setExerciseSearch] = useState("");
  const [chosenIds, setChosenIds] = useState<number[]>([]);
  const [personalize, setPersonalize] = useState(false);
  const [message, setMessage] = useState("");
  const [scope, setScope] = useState<ProgressScope>("main");
  const [repIncrement, setRepIncrement] = useState(0);
  const [rirIncrement, setRirIncrement] = useState(0);
  const [deload, setDeload] = useState(false);
  const [preview, setPreview] = useState<PlanDraft | null>(null);
  const [savedSnapshot, setSavedSnapshot] = useState(() => JSON.stringify(plan.draft || { days: [] }));
  const hasUnsavedChanges = plan.status === "draft" && JSON.stringify(draft) !== savedSnapshot;
  const [pending, start] = useTransition();
  const editable = plan.status === "draft" || (plan.status === "published" && personalize);
  const change = (next: PlanDraft) => { setDraft(next); setPreview(null); };
  const updateDay = (di: number, fn: (day: PlanDay) => PlanDay) =>
    change({ days: draft.days.map((d, i) => i === di ? fn(d) : d) });
  const updateBlock = (di: number, bi: number, fn: (block: PlanBlock) => PlanBlock) =>
    updateDay(di, (d) => ({ ...d, blocks: d.blocks.map((b, i) => i === bi ? fn(b) : b) }));
  const updateItem = (di: number, bi: number, ii: number, fn: (item: PlanItem) => PlanItem) =>
    updateBlock(di, bi, (b) => ({ ...b, items: b.items.map((x, i) => i === ii ? fn(x) : x) }));
  const moveItem = (di: number, fromBlock: number, itemIndex: number, toBlock: number) => {
    if (fromBlock === toBlock) return;
    updateDay(di, day => {
      const blocks = day.blocks.map(block => ({ ...block, items: [...block.items] }));
      const [item] = blocks[fromBlock].items.splice(itemIndex, 1);
      if (item) blocks[toBlock].items.push(item);
      return { ...day, blocks };
    });
    setMessage("Ejercicio movido. Guardá los cambios para conservar la nueva ubicación.");
  };
  const updateRx = (di: number, bi: number, ii: number, patch: Partial<Prescription>) =>
    updateItem(di, bi, ii, (x) => ({ ...x, prescriptions: Array.from({ length: plan.durationWeeks }, (_, i) => i === week ? { ...(x.prescriptions[i] || {}), ...patch } : (x.prescriptions[i] || {})) }));
  const updateCircuit = (di: number, bi: number, patch: Partial<CircuitWeek>) =>
    updateBlock(di, bi, (block) => {
      const defaults: CircuitWeek = { rounds: 4, workSeconds: 25, restSeconds: 15, betweenRoundsSeconds: 180, rpe: 9 };
      const circuitWeeks = Array.from({ length: plan.durationWeeks }, (_, i) =>
        i === week ? { ...defaults, ...(block.circuitWeeks?.[i] || {}), ...patch } : (block.circuitWeeks?.[i] || defaults));
      return { ...block, circuitWeeks };
    });
  const copyDayWeek = (di: number) => {
    const day = draft.days[di];
    if (!day || plan.durationWeeks < 2) return;
    const targets = Array.from({ length: plan.durationWeeks }, (_, i) => i).filter(i => i !== week);
    const items = day.blocks.flatMap(block => block.items);
    if (!items.length) { setMessage("Primero agregá ejercicios al día para copiar sus valores."); return; }
    const changed = items.some(item => targets.some(i =>
      JSON.stringify(item.prescriptions[i] || {}) !== JSON.stringify(item.prescriptions[week] || {})
    ));
    const message = changed
      ? `¿Copiar los valores de todos los ejercicios del día ${di + 1}, semana ${week + 1}, a las demás semanas? Se reemplazarán los valores personalizados de esas semanas.`
      : `¿Copiar los valores de todos los ejercicios del día ${di + 1}, semana ${week + 1}, a las demás semanas?`;
    if (!window.confirm(message)) return;
    updateDay(di, current => ({ ...current, blocks: current.blocks.map(block => ({
      ...block,
      items: block.items.map(item => ({
        ...item,
        prescriptions: Array.from({ length: plan.durationWeeks }, (_, i) =>
          i === week ? (item.prescriptions[i] || {}) : { ...(item.prescriptions[week] || {}) }
        ),
      })),
      circuitWeeks: block.circuitWeeks?.map((cw, i) =>
        i === week ? cw : { ...(block.circuitWeeks?.[week] || cw) }
      ),
    })) }));
    setMessage(`Día ${di + 1}: valores de la semana ${week + 1} copiados a las demás. Guardá los cambios.`);
  };
  const copyPrevious = () => {
    if (week < 1) return;
    if (!window.confirm("¿Copiar los parámetros de la semana " + week + " a la semana " + (week + 1) + "? Se reemplazarán los parámetros actuales de los ejercicios seleccionados.")) return;
    change(transformWeeks(draft, week - 1, [week], (rx) => ({ ...rx }), scope));
    setPreview(null);
    setMessage("Parámetros copiados. Presioná Guardar borrador para persistirlos.");
  };
  const makeProgression = () => transformWeeks(draft, 0, Array.from({ length: plan.durationWeeks - 1 }, (_, i) => i + 1), (rx, targetWeek) => {
    const isDeload = deload && targetWeek === plan.durationWeeks - 1 && plan.durationWeeks > 2;
    const result = { ...rx };
    const reps = numeric(rx.reps);
    const rir = numeric(rx.rir);
    if (reps !== null) result.reps = String(Math.max(1, Math.round(reps + (isDeload ? 0 : targetWeek * repIncrement))));
    if (rir !== null) result.rir = String(bounded(rir + (isDeload ? 1 : targetWeek * rirIncrement), 0, 10));
    if (isDeload && numeric(rx.sets) !== null) result.sets = Math.max(1, Math.round(Number(rx.sets) * 0.7));
    return result;
  }, scope);
  const applyProgression = () => {
    if (!preview) return;
    if (!window.confirm("¿Aplicar la progresión a las semanas 2 a " + plan.durationWeeks + "? Se reemplazarán los parámetros existentes del alcance seleccionado.")) return;
    change(preview);
    setPreview(null);
    setMessage("Progresión aplicada localmente. Revisá las semanas y presioná Guardar borrador.");
  };
  function run(fn: () => Promise<{ success: boolean; error?: string; id?: number }>, onSuccess?: (id?: number) => void, successMessage = "Operación completada") {
    if (pending) return;
    setMessage(""); start(async () => {
      try {
        const result = await fn();
        setMessage(result.success ? successMessage : result.error || "No se pudo completar la operación.");
        if (result.success) { onSuccess?.(result.id); router.refresh(); }
      } catch {
        setMessage("No pudimos confirmar la operación. Revisá el estado antes de volver a intentarlo.");
      }
    });
  }
  const saveDraft = () => {
    const snapshot = JSON.stringify(draft);
    run(() => saveTrainingPlanDraft(plan.id, draft), () => setSavedSnapshot(snapshot));
  };
  const saveAndPublish = () => {
    if (!window.confirm("¿Finalizar la rutina para poder asignarla a tus alumnos?")) return;
    run(async () => {
      const saved = await saveTrainingPlanDraft(plan.id, draft);
      if (!saved.success) return saved;
      setSavedSnapshot(JSON.stringify(draft));
      return publishTrainingPlan(plan.id);
    }, () => router.refresh());
  };
  function openPicker(di: number, bi: number) {
    if (!editable || pending) return;
    setExerciseSearch("");
    setChosenIds([]);
    setPicker({ di, bi });
  }

  function addSelectedExercises() {
    if (!picker || !editable || pending || !draft.days[picker.di]?.blocks[picker.bi]) return;
    const selected = chosenIds.flatMap(id => exercises.filter(ex => ex.id === id).slice(0, 1));
    if (!selected.length) return;
    updateBlock(picker.di, picker.bi, block => ({
      ...block,
      items: [...block.items, ...selected.map(ex => ({
        ...blank(plan.durationWeeks), title: ex.name, imageUrl: ex.imageUrl, instructions: ex.instructions,
      }))],
    }));
    setPicker(null);
    setChosenIds([]);
  }

  function removeDay(di: number) {
    if (!editable || pending || !window.confirm("¿Eliminar este día y todos sus ejercicios?")) return;
    const days = draft.days.filter((_, index) => index !== di);
    setSelectedDay(Math.max(0, Math.min(di, days.length - 1)));
    change({ days });
  }

  function duplicatePlan() {
    if (hasUnsavedChanges && !window.confirm("Hay cambios sin guardar. La copia se realizará a partir de la última versión guardada. ¿Continuar?")) return;
    run(() => duplicateTrainingPlan(plan.id), id => { if (id) router.push("/trainer/rutinas/planes/" + id); });
  }

  const totalExercises = draft.days.reduce((total, day) => total + day.blocks.reduce((count, block) => count + block.items.length, 0), 0);
  const filteredExercises = exercises.filter(ex => ex.name.toLocaleLowerCase("es-AR").includes(exerciseSearch.trim().toLocaleLowerCase("es-AR")));

  return (
    <div className="mx-auto w-full min-w-0 space-y-3 pb-4 text-foreground">
      <Link href="/trainer/rutinas/planes" onClick={e => { if (hasUnsavedChanges && !window.confirm("Hay cambios sin guardar. ¿Salir de la planificación?")) e.preventDefault(); }} className="inline-flex min-h-9 items-center gap-2 text-sm font-medium text-primary">
        <ArrowLeft aria-hidden="true" className="size-4" /> Mis planificaciones
      </Link>
      <header className="rounded-2xl border border-primary/20 bg-card p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="mb-1 text-xs font-semibold text-primary">{plan.status === "draft" ? "Borrador" : plan.status === "published" ? "Publicada" : plan.status}</p>
            <h1 className="break-words text-2xl font-semibold tracking-tight sm:text-3xl">{plan.title}</h1>
            <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
              <span>{plan.durationWeeks} {plan.durationWeeks === 1 ? "semana" : "semanas"}</span>
              <span>{draft.days.length} {draft.days.length === 1 ? "día" : "días"}</span>
              <span>{totalExercises} {totalExercises === 1 ? "ejercicio" : "ejercicios"}</span>
            </p>
          </div>
          <button type="button" className={button + " shrink-0"} disabled={pending} onClick={duplicatePlan}><Copy aria-hidden="true" className="size-4" /> Duplicar rutina</button>
        </div>
      </header>

      {plan.status === "draft" && (
        <div className="z-30 flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-card p-3 sm:flex-row sm:items-center sm:justify-between md:sticky md:top-2" role="region" aria-label="Acciones de la rutina">
          <span role="status" className="text-sm font-medium text-muted-foreground">{pending ? "Procesando..." : hasUnsavedChanges ? "Cambios sin guardar" : "Cambios guardados"}</span>
          <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2 sm:flex">
            <button type="button" className={button} disabled={pending || !hasUnsavedChanges} onClick={saveDraft}><Save aria-hidden="true" className="size-4" /> Guardar</button>
            <button type="button" className={primary} disabled={pending} onClick={saveAndPublish}>Guardar y publicar <ArrowRight aria-hidden="true" className="size-4" /></button>
          </div>
        </div>
      )}

      {message && <p role="status" className="rounded-xl border border-primary/20 bg-primary/5 p-3 text-sm break-words">{message}</p>}

      {plan.status === "published" && (
        <section id="asignar-alumno" aria-labelledby="assign-plan-title" className="space-y-4 rounded-2xl border border-primary/20 bg-card p-5">
          <div>
            <h2 id="assign-plan-title" className="text-lg font-semibold">Asignar a un alumno</h2>
            <p className="mt-1 text-sm text-muted-foreground">La asignación no modifica la planificación original.</p>
          </div>
          {members.length ? (
            <>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                <label className="min-w-0 flex-1 text-sm font-medium">Alumno
                  <select aria-label="Alumno" className={field + " mt-1.5"} disabled={pending} value={memberId} onChange={e => setMemberId(Number(e.target.value))}>
                    <option value={0}>Seleccioná un alumno</option>
                    {members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                  </select>
                </label>
                <button type="button" className={primary + " shrink-0"} disabled={pending || !memberId} onClick={() => run(() => assignTrainingPlan(plan.id, memberId, personalize ? draft : undefined), () => { setMemberId(0); setPersonalize(false); change(structuredClone(plan.draft)); }, `Rutina asignada correctamente a ${members.find(m => m.id === memberId)?.name || "este alumno"}.`)}><CheckCircle2 aria-hidden="true" className="size-4" /> Confirmar asignación</button>
              </div>
              <label className="flex items-start gap-2 text-sm text-muted-foreground">
                <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-primary" disabled={pending} checked={personalize} onChange={e => { if (!e.target.checked && !window.confirm("¿Descartar la personalización local?")) return; setPersonalize(e.target.checked); change(structuredClone(plan.draft)); }} />
                Personalizar ejercicios y cargas para este alumno antes de asignar
              </label>
              {personalize && <p className="rounded-lg border border-primary/20 bg-primary/10 p-3 text-xs">Personalización activa. Editá los ejercicios de abajo; la plantilla original no cambiará.</p>}
            </>
          ) : <p className="text-sm text-muted-foreground">Todavía no hay alumnos disponibles para asignar.</p>}
        </section>
      )}

      <fieldset disabled={pending} className="min-w-0 space-y-3">
        <datalist id="trainer-exercise-catalog">{exercises.map(ex => <option key={ex.id} value={ex.name} />)}</datalist>
        <section className="min-w-0 space-y-3 rounded-2xl border border-border bg-card p-3 sm:p-4" aria-label="Seleccionar día y semana">
          <div className="grid min-w-0 gap-3 xl:grid-cols-2 xl:gap-5">
            <div className="min-w-0 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">Días de entrenamiento</h2>
                {editable && <button type="button" className={button} disabled={draft.days.length >= 7} onClick={() => { setSelectedDay(draft.days.length); change({ days: [...draft.days, { title: "Día " + (draft.days.length + 1), modality: "strength", blocks: suggestedSections() }] }); }}><Plus aria-hidden="true" className="size-4" /> Agregar día</button>}
              </div>
              {draft.days.length === 0 ? <p className="text-sm text-muted-foreground">Agregá un día para comenzar.</p> : (
                <nav aria-label="Seleccionar día" className="flex min-w-0 gap-1.5 overflow-x-auto pb-1">
                  {draft.days.map((day, di) => <button key={di} type="button" aria-pressed={selectedDay === di} onClick={() => setSelectedDay(di)} className={`min-h-11 max-w-48 shrink-0 truncate rounded-xl border px-3 py-2 text-sm font-medium ${selectedDay === di ? "border-primary/40 bg-primary/10 text-primary" : "border-border bg-background/50"}`}>{day.title || `Día ${di + 1}`}</button>)}
                </nav>
              )}
            </div>
            <div className="min-w-0 space-y-2 border-t border-border pt-3 xl:border-l xl:border-t-0 xl:pl-5 xl:pt-0">
              <div className="flex min-h-11 flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-2 text-sm font-semibold"><CalendarDays aria-hidden="true" className="size-4 text-primary" /> Semana {week + 1} de {plan.durationWeeks}</p>
                <div className="flex gap-1">
                  <button type="button" aria-label="Semana anterior" disabled={week === 0} onClick={() => setWeek(w => Math.max(0, w - 1))} className={button + " !px-2"}><ChevronLeft aria-hidden="true" className="size-4" /></button>
                  <button type="button" aria-label="Semana siguiente" disabled={week >= plan.durationWeeks - 1} onClick={() => setWeek(w => Math.min(plan.durationWeeks - 1, w + 1))} className={button + " !px-2"}><ChevronRight aria-hidden="true" className="size-4" /></button>
                </div>
              </div>
              <nav aria-label="Seleccionar semana" className="flex min-w-0 gap-1.5 overflow-x-auto pb-1">
                {Array.from({ length: plan.durationWeeks }, (_, i) => <button key={i} type="button" aria-label={`Semana ${i + 1}`} aria-pressed={week === i} className={`min-h-11 min-w-11 shrink-0 rounded-xl border px-3 text-sm font-semibold ${week === i ? "border-primary bg-primary/10 text-primary" : "border-border bg-background/50"}`} onClick={() => setWeek(i)}>{i + 1}</button>)}
              </nav>
            </div>
          </div>
          {draft.days.map((day, di) => selectedDay !== di ? null : (
            <div key={di} className="flex min-w-0 flex-col gap-2 border-t border-border pt-3 xl:flex-row xl:items-end">
              <label className="min-w-0 flex-1 text-xs font-medium">Nombre del día
                <input aria-label="Nombre del día" className={field + " mt-1"} disabled={!editable} value={day.title} onChange={e => updateDay(di, d => ({ ...d, title: e.target.value }))} />
              </label>
              {editable && (
                <div className="flex min-w-0 flex-wrap gap-2">
                  {plan.durationWeeks > 1 && <button type="button" title="Copiá las series, repeticiones y tiempos del día a las otras semanas" className={button + " flex-1 border-primary/30 text-primary xl:flex-none"} onClick={() => copyDayWeek(di)}><Copy aria-hidden="true" className="size-4 shrink-0" /> Copiar a otras semanas</button>}
                  <button type="button" className={button + " flex-1 text-rose-500 xl:flex-none"} onClick={() => removeDay(di)}><Trash2 aria-hidden="true" className="size-4 shrink-0" /> Eliminar día</button>
                </div>
              )}
            </div>
          ))}
        </section>

        {draft.days.map((day, di) => selectedDay !== di ? null : (
          <section key={di} className="min-w-0 space-y-3">
            {day.blocks.map((block, bi) => (
              <article key={bi} className="min-w-0 space-y-2.5 rounded-2xl border border-border bg-card p-3 sm:p-4">
                <div className="flex min-w-0 flex-wrap items-center gap-3">
                  <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><Dumbbell aria-hidden="true" className="size-5" /></div>
                  <div className="min-w-0 flex-1">
                    <h3 className="break-words text-base font-semibold">{block.title || "Sección sin nombre"}</h3>
                    <p className="mt-1 text-xs text-muted-foreground">{block.items.length} {block.items.length === 1 ? "ejercicio" : "ejercicios"}{block.type === "circuit" ? " · Circuito" : block.type === "main" && block.strengthMode === "biserie" ? " · Biserie" : block.type === "main" && block.strengthMode === "triserie" ? " · Triserie" : ""}</p>
                  </div>
                  {editable && <button type="button" className={primary + " w-full sm:w-auto sm:shrink-0"} onClick={() => openPicker(di, bi)}><Plus aria-hidden="true" className="size-4 shrink-0" /> Agregar ejercicios</button>}
                </div>
                <details className="rounded-lg border border-border bg-background/30 px-3 py-2">
                  <summary className="cursor-pointer text-sm font-medium text-muted-foreground">Configurar sección</summary>
                  <div className="mt-3 space-y-3">
                    <div className="grid min-w-0 gap-3 sm:grid-cols-2">
                      <label className="min-w-0 text-sm font-medium">Título<input aria-label="Título de la sección" className={field + " mt-1"} disabled={!editable} value={block.title} onChange={e => updateBlock(di, bi, b => ({ ...b, title: e.target.value }))} /></label>
                      <label className="min-w-0 text-sm font-medium">Tipo de entrenamiento
                        <select aria-label="Tipo de bloque" disabled={!editable} className={field + " mt-1"} value={block.type} onChange={e => updateBlock(di, bi, b => ({ ...b, type: e.target.value as PlanBlock["type"] }))}>
                          {["warmup","main","circuit","cooldown","custom"].map(x => <option key={x} value={x}>{({warmup:"Entrada en calor",main:"Principal",circuit:"Circuito",cooldown:"Vuelta a la calma",custom:"Otro"} as Record<string,string>)[x]}</option>)}
                        </select>
                      </label>
                    </div>
                    {editable && <button type="button" className={button + " text-rose-500"} onClick={() => { if (window.confirm("¿Eliminar esta sección y todos sus ejercicios?")) updateDay(di, d => ({ ...d, blocks: d.blocks.filter((_, i) => i !== bi) })); }}><Trash2 aria-hidden="true" className="size-4" /> Eliminar sección</button>}
        {block.type === "main" && <details className="rounded-xl border border-primary/30 bg-primary/5 p-3"><summary className="cursor-pointer text-sm font-medium">Opciones avanzadas: biseries y triseries</summary><div className="mt-3 space-y-3">
          <div><h3 className="text-sm font-semibold">Cómo se ejecuta este bloque</h3><p className="text-xs text-muted-foreground">Agrupá los ejercicios y definí el descanso al terminar cada vuelta. No modifica las series, repeticiones ni RIR que ya cargaste.</p></div>
          <label className="block max-w-xs text-xs font-medium">Modalidad del bloque
            <select className={field + " mt-1"} disabled={!editable} value={block.strengthMode || "individual"} onChange={e => updateBlock(di, bi, b => ({ ...b, strengthMode: e.target.value as NonNullable<PlanBlock["strengthMode"]> }))}>
              <option value="individual">Ejercicios individuales</option>
              <option value="biserie">Biserie · 2 ejercicios seguidos</option>
              <option value="triserie">Triserie · 3 ejercicios seguidos</option>
            </select>
          </label>
          {(block.strengthMode === "biserie" || block.strengthMode === "triserie") && <>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-medium">Descanso mínimo entre vueltas (seg)
                <input type="number" min={0} max={7200} step={1} className={field + " mt-1"} disabled={!editable} value={block.betweenSetsRestMinSeconds ?? ""} placeholder="Ej. 180" onChange={e => updateBlock(di, bi, b => ({ ...b, betweenSetsRestMinSeconds: e.target.value === "" ? undefined : Number(e.target.value) }))}/>
              </label>
              <label className="text-xs font-medium">Descanso máximo entre vueltas (seg)
                <input type="number" min={0} max={7200} step={1} className={field + " mt-1"} disabled={!editable} value={block.betweenSetsRestMaxSeconds ?? ""} placeholder="Ej. 300" onChange={e => updateBlock(di, bi, b => ({ ...b, betweenSetsRestMaxSeconds: e.target.value === "" ? undefined : Number(e.target.value) }))}/>
              </label>
            </div>
            <div className="rounded-lg border border-primary/20 bg-background/70 p-3 text-sm">
              <p className="font-semibold">{block.strengthMode === "triserie" ? "Triserie" : "Biserie"} · Orden de ejecución</p>
              <ol className="mt-2 list-inside list-decimal space-y-1">{block.items.map(item => <li key={item.key}>{item.title || "Ejercicio sin nombre"}</li>)}</ol>
              <p className="mt-2 text-xs font-medium text-primary">Al terminar la secuencia: descansar {block.betweenSetsRestMinSeconds !== undefined ? block.betweenSetsRestMinSeconds + " a " : ""}{block.betweenSetsRestMaxSeconds !== undefined ? block.betweenSetsRestMaxSeconds : "—"} segundos y repetir según las series de la semana.</p>
              {block.items.length !== (block.strengthMode === "triserie" ? 3 : 2) && <p className="mt-2 text-xs text-amber-500">Revisá la cantidad de ejercicios: esta modalidad requiere {block.strengthMode === "triserie" ? 3 : 2}.</p>}
            </div>
          </>}
        </div></details>}
                  </div>
                </details>
        {block.type === "circuit" && <div className="rounded-xl border border-primary/30 bg-primary/5 p-4 space-y-3">
          <div><h3 className="font-semibold text-sm">Configuración del circuito · Semana {week + 1}</h3><p className="text-xs text-muted-foreground">Los valores se aplican a todos los ejercicios de este bloque. Cada semana tiene su propia configuración.</p></div>
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-5">
            {([
              ["rounds", "Vueltas", 1, 100],
              ["workSeconds", "Trabajo (seg)", 1, 3600],
              ["restSeconds", "Pausa (seg)", 0, 3600],
              ["betweenRoundsSeconds", "Entre vueltas (seg)", 0, 7200],
              ["rpe", "Esfuerzo RPE", 1, 10]
            ] as const).map(([key, label, min, max]) => {
              const defaults: CircuitWeek = { rounds: 4, workSeconds: 25, restSeconds: 15, betweenRoundsSeconds: 180, rpe: 9 };
              return <label key={key} className="text-xs font-medium">{label}
                <input type="number" min={min} max={max} step={1} disabled={!editable} className={field + " mt-1"} value={block.circuitWeeks?.[week]?.[key] ?? defaults[key]}
                  onChange={(e) => { const value = Number(e.target.value); if (e.target.value !== "" && Number.isInteger(value) && value >= min && value <= max) updateCircuit(di, bi, { [key]: value }); }}/>
              </label>;
            })}
          </div>
          {editable && plan.durationWeeks > 1 && <button type="button" className={button + " text-xs"} onClick={() => {
            if (!window.confirm("¿Copiar los tiempos y vueltas de la semana " + (week + 1) + " a las demás semanas de este circuito? Se reemplazarán sus valores actuales.")) return;
            updateBlock(di, bi, b => {
              const defaults: CircuitWeek = { rounds: 4, workSeconds: 25, restSeconds: 15, betweenRoundsSeconds: 180, rpe: 9 };
              const source = { ...defaults, ...(b.circuitWeeks?.[week] || {}) };
              return { ...b, circuitWeeks: Array.from({ length: plan.durationWeeks }, () => ({ ...source })) };
            });
          }}>Copiar configuración a las demás semanas</button>}
          <p className="text-xs text-muted-foreground">Agregá los ejercicios debajo en el orden de ejecución. Guardá los cambios para conservar la configuración.</p>
        </div>}
                {block.items.map((item, ii) => {
                  const rx = item.prescriptions[week] || {};
                  return (
                    <div key={item.key} className="min-w-0 space-y-3 rounded-xl border border-border bg-background/50 p-3">
                      <div className="flex min-w-0 items-start gap-3">
                        {item.imageUrl ? (
                          <img src={item.imageUrl} alt={"Demostración de " + item.title} loading="lazy" className="size-12 shrink-0 rounded-lg border border-border bg-muted object-contain" />
                        ) : <div aria-hidden="true" className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><Dumbbell className="size-5" /></div>}
                        <div className="min-w-0 flex-1 self-center">
                          <h4 className="break-words text-sm font-semibold">{ii + 1}. {item.title || "Ejercicio nuevo"}</h4>
                          <p className="mt-1 text-xs text-muted-foreground">{block.type === "circuit" ? "Circuito" : `Semana ${week + 1}`}</p>
                        </div>
          {editable && <div className="flex shrink-0 items-center gap-1" aria-label="Ordenar ejercicios">
            <button type="button" aria-label={"Subir " + (item.title || "ejercicio")} title="Subir ejercicio" disabled={ii === 0} className={button + " !px-2 disabled:cursor-not-allowed disabled:opacity-30"} onClick={() => updateBlock(di, bi, b => { const items = [...b.items]; [items[ii - 1], items[ii]] = [items[ii], items[ii - 1]]; return { ...b, items }; })}>↑</button>
            <button type="button" aria-label={"Bajar " + (item.title || "ejercicio")} title="Bajar ejercicio" disabled={ii === block.items.length - 1} className={button + " !px-2 disabled:cursor-not-allowed disabled:opacity-30"} onClick={() => updateBlock(di, bi, b => { const items = [...b.items]; [items[ii], items[ii + 1]] = [items[ii + 1], items[ii]]; return { ...b, items }; })}>↓</button>
          </div>}
                      </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <label className="text-xs font-medium text-muted-foreground col-span-2 sm:col-span-4">Nombre del ejercicio
              <input list="trainer-exercise-catalog" className={field + " mt-1"} disabled={!editable} placeholder="Buscar o escribir ejercicio" value={item.title} onChange={(e) => {
                const name = e.target.value;
                const ex = exercises.find(x => x.name.toLocaleLowerCase() === name.toLocaleLowerCase());
                updateItem(di, bi, ii, current => ({ ...current, title: name, imageUrl: ex?.imageUrl ?? current.imageUrl, instructions: ex?.instructions ?? current.instructions }));
              }}/>
            </label>
            {block.type !== "circuit" && <>
            <label className="text-xs font-medium text-muted-foreground">Series
              <input aria-label="Series" type="number" min={0} className={field + " mt-1"} disabled={!editable} value={rx.sets ?? ""} onChange={e => updateRx(di,bi,ii,{sets:e.target.value === "" ? undefined : Number(e.target.value)})}/>
            </label>
            <label className="text-xs font-medium text-muted-foreground">Repeticiones
              <input aria-label="Repeticiones" className={field + " mt-1"} disabled={!editable} value={rx.reps ?? ""} onChange={e => updateRx(di,bi,ii,{reps:e.target.value})}/>
            </label>
            <label className="text-xs font-medium text-muted-foreground">Descanso (seg)
              <input aria-label="Pausa en segundos" type="number" min={0} className={field + " mt-1"} disabled={!editable} value={rx.restSeconds ?? ""} onChange={e => updateRx(di,bi,ii,{restSeconds:e.target.value === "" ? undefined : Number(e.target.value)})}/>
            </label>
            <label className="text-xs font-medium text-muted-foreground">RIR (opcional)
              <input aria-label="RIR" className={field + " mt-1"} disabled={!editable} placeholder="Ej.: 2" value={rx.rir ?? ""} onChange={e => updateRx(di,bi,ii,{rir:e.target.value})}/>
            </label>
            </>}
          </div>
                      <details className="rounded-lg border border-border p-3">
                        <summary className="cursor-pointer text-sm font-medium">Más opciones del ejercicio</summary>
                        <div className="mt-3 space-y-3">
          {editable && day.blocks.length > 1 && <label className="block text-xs font-medium text-muted-foreground">Mover ejercicio a otro bloque
            <select aria-label={"Mover " + (item.title || "ejercicio") + " a otro bloque"} className={field + " mt-1"} value={bi} onChange={e => moveItem(di, bi, ii, Number(e.target.value))}>
              {day.blocks.map((target, targetIndex) => <option key={targetIndex} value={targetIndex}>{targetIndex + 1}. {target.title || "Bloque sin nombre"}{targetIndex === bi ? " (actual)" : ""}</option>)}
            </select>
          </label>}
          <details className="rounded-lg border border-border bg-muted/10 p-3 ">
            <summary className="cursor-pointer text-sm font-semibold text-cyan-700 dark:text-primary">Indicaciones e imagen (opcional)</summary>
            <div className="mt-3">
          <div className="flex min-w-0 flex-wrap gap-2 items-start">
            <div className="min-w-0 flex-1 space-y-2">

              <select aria-label="Seleccionar ejercicio del catálogo" className={field} disabled={!editable} value="" onChange={(e) => { const ex = exercises.find((x) => x.id === Number(e.target.value)); if (!ex) return; updateItem(di, bi, ii, (current) => ({ ...current, title: ex.name, imageUrl: ex.imageUrl, instructions: ex.instructions, prescriptions: current.prescriptions })); setPreview(null); setMessage("Ejercicio seleccionado. Se conservaron las cargas de todas las semanas; guardá el borrador para confirmar el cambio."); }}>
                <option value="">Elegir de Mis Ejercicios (biblioteca personal)</option>
                {exercises.map((ex) => <option key={ex.id} value={ex.id}>{ex.name}</option>)}
              </select>
              <Link href="/trainer/ejercicios" className="inline-block text-xs font-semibold text-primary underline dark:text-primary">+ Crear o administrar mis ejercicios</Link>
              <details className="rounded-lg border border-border bg-background p-2 ">
                <summary className="cursor-pointer text-xs font-semibold text-muted-foreground">Opciones avanzadas de imagen</summary>
                <label className="mt-2 block text-xs text-muted-foreground">Dirección de la imagen (URL)
                  <input aria-label="URL de imagen" placeholder="https://... imagen demostrativa" className={field + " mt-1"} disabled={!editable} value={item.imageUrl || ""} onChange={(e) => updateItem(di, bi, ii, (x) => ({ ...x, imageUrl: e.target.value }))}/>
                </label>
              </details>
              <textarea aria-label="Instrucciones" placeholder="Indicaciones técnicas" className={field} disabled={!editable} value={item.instructions || ""} onChange={(e) => updateItem(di, bi, ii, (x) => ({ ...x, instructions: e.target.value }))}/>
            </div>
          </div>
            </div>
          </details>
          {block.type !== "circuit" && <details className="rounded-lg border border-border bg-muted/10 p-3 ">
            <summary className="cursor-pointer text-sm font-semibold">Ajustar series, repeticiones y RIR por semana <span className="font-normal text-muted-foreground">· Opcional</span></summary>
          <div className="mt-3 space-y-3">
            <p className="text-xs text-muted-foreground">Cada columna corresponde a una semana. Podés cambiar series, repeticiones, RIR y descanso sin modificar las otras semanas. Guardá los cambios al terminar.</p>
            <div className="overflow-x-auto rounded-xl border border-border bg-background ">
              <table className="w-full min-w-[600px] border-collapse text-left text-xs sm:text-sm">
                <thead className="bg-slate-100 dark:bg-slate-800">
                  <tr><th scope="col" className="sticky left-0 z-10 bg-slate-100 p-3 font-semibold dark:bg-slate-800">Parámetro</th>{Array.from({ length: plan.durationWeeks }, (_, wi) => <th scope="col" key={wi} className={`p-3 text-center font-semibold ${wi === week ? "bg-cyan-100 text-cyan-800 dark:bg-cyan-950 dark:text-cyan-200" : ""}`}>Semana {wi + 1}</th>)}</tr>
                </thead>
                <tbody>
                  {([["sets","Series"],["reps","Repeticiones"],["rir","RIR"],["restSeconds","Descanso (seg)"],["tempo","Tempo"],["distanceMeters","Distancia (m)"],["durationSeconds","Duración (seg)"],["pace","Ritmo"]] as const).map(([key, label]) => {
                    const show = ["sets","reps","rir","restSeconds"].includes(key) || item.prescriptions.some(p => p[key] !== undefined && p[key] !== null && String(p[key]).trim() !== "");
                    if (!show) return null;
                    const isNumeric = ["sets","restSeconds","distanceMeters","durationSeconds"].includes(key);
                    return <tr key={key} className="border-t border-border ">
                      <th scope="row" className="sticky left-0 z-10 bg-background p-3 font-medium">{label}</th>
                      {Array.from({ length: plan.durationWeeks }, (_, wi) => <td key={wi} className={`p-1.5 ${wi === week ? "bg-cyan-50 dark:bg-cyan-950/40" : ""}`}>
                        <input aria-label={`${label}, semana ${wi + 1}, ${item.title || "ejercicio"}`} className="w-full min-w-20 rounded-md border border-border bg-background px-2 py-2 text-center text-sm focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary disabled:opacity-70 " disabled={!editable} type={isNumeric ? "number" : "text"} min={isNumeric ? 0 : undefined} value={item.prescriptions[wi]?.[key] ?? ""} onChange={(e) => {
                          const value = isNumeric ? (e.target.value === "" ? undefined : Number(e.target.value)) : e.target.value;
                          updateItem(di, bi, ii, (current) => ({ ...current, prescriptions: Array.from({ length: plan.durationWeeks }, (_, index) => index === wi ? { ...(current.prescriptions[index] || {}), [key]: value } : (current.prescriptions[index] || {})) }));
                        }}/>
                      </td>)}
                    </tr>;
                  })}
                </tbody>
              </table>
            </div>
            <details className="rounded-lg border border-border p-3 ">
              <summary className="cursor-pointer text-sm font-medium">Notas por semana</summary>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {Array.from({ length: plan.durationWeeks }, (_, wi) => <label key={wi} className="space-y-1 text-xs font-medium">Semana {wi + 1}
                  <textarea className={field} disabled={!editable} rows={2} value={item.prescriptions[wi]?.notes || ""} placeholder="Observaciones para esta semana" onChange={(e) => updateItem(di, bi, ii, (current) => ({ ...current, prescriptions: Array.from({ length: plan.durationWeeks }, (_, index) => index === wi ? { ...(current.prescriptions[index] || {}), notes: e.target.value } : (current.prescriptions[index] || {})) }))}/>
                </label>)}
              </div>
            </details>
          </div>
          </details>}
                        {editable && <button type="button" className={button + " text-rose-500"} onClick={() => { if (window.confirm("¿Quitar este ejercicio?")) updateBlock(di, bi, b => ({ ...b, items: b.items.filter((_, i) => i !== ii) })); }}><Trash2 aria-hidden="true" className="size-4" /> Quitar ejercicio</button>}
                        </div>
                      </details>
                    </div>
                  );
                })}
              </article>
            ))}
            {editable && <button type="button" className={button + " w-full border-dashed border-primary/40 text-primary"} onClick={() => updateDay(di, d => ({ ...d, blocks: [...d.blocks, { title: "Nueva sección", type: "custom", items: [] }] }))}><Plus aria-hidden="true" className="size-4" /> Agregar sección</button>}
          </section>
        ))}
    {editable && <details className="rounded-xl border border-border bg-muted/10 p-4 " aria-label="Progresión semanal avanzada">
      <summary className="cursor-pointer list-item text-sm font-semibold">Progresión entre semanas (opcional) <span className="ml-2 font-normal text-muted-foreground">· Sin aumentos automáticos por defecto</span></summary>
      <div className="mt-4 space-y-3">
      <h2 className="font-semibold">Automatización semanal</h2>
      <p className="text-sm text-muted-foreground">Las semanas mantienen parámetros independientes. Los cambios se guardan al presionar Guardar borrador.</p>
      <label className="block text-sm">Aplicar a
        <select className={field} value={scope} onChange={(e) => { setScope(e.target.value as ProgressScope); setPreview(null); }}>
          <option value="main">Solo bloques principales (recomendado)</option>
          <option value="all">Todos los ejercicios e intervalos</option>
        </select>
      </label>
      <button type="button" className={button} disabled={week === 0 || pending} onClick={copyPrevious}>Copiar semana anterior a semana {week + 1}</button>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="text-sm">Aumentar repeticiones por semana (0 = mantener)
          <input type="number" className={field} step={1} min={-20} max={20} value={repIncrement} onChange={e => { setRepIncrement(bounded(Number(e.target.value) || 0, -20, 20)); setPreview(null); }} />
        </label>
        <label className="text-sm">Cambio de RIR por semana (0 = mantener)
          <input type="number" className={field} step={1} min={-5} max={5} value={rirIncrement} onChange={e => { setRirIncrement(bounded(Number(e.target.value) || 0, -5, 5)); setPreview(null); }} />
        </label>
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={deload} onChange={e => { setDeload(e.target.checked); setPreview(null); }} />Última semana de descarga (series -30%, RIR +1 respecto de semana 1)</label>
      <p className="text-xs text-muted-foreground">La progresión parte de la Semana 1. Ajusta repeticiones numéricas y RIR; conserva tiempos, distancias y descansos.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={button} disabled={pending || plan.durationWeeks < 2} onClick={() => setPreview(makeProgression())}>Vista previa de progresión</button>
        {preview && <button type="button" className={primary} onClick={applyProgression}>Aplicar progresión</button>}
        {preview && <button type="button" className={button} onClick={() => setPreview(null)}>Cancelar</button>}
      </div>
      {preview && <div className="max-h-80 overflow-auto rounded-lg border p-3 text-sm">
        <p className="font-semibold mb-2">Vista previa (sin guardar)</p>
        {preview.days.map((day, di) => <div key={di} className="mb-3">
          <p className="font-medium">{day.title}</p>
          {day.blocks.filter(block => scope === "all" || block.type === "main").flatMap(block => block.items).map(item => <div key={item.key} className="border-b py-1">
            <span>{item.title}: </span>
            {item.prescriptions.map((rx, wi) => <span key={wi} className="mr-2 whitespace-nowrap">S{wi + 1}: {rx.sets ?? "—"}×{rx.reps ?? "—"} · RIR {rx.rir ?? "—"}</span>)}
          </div>)}
        </div>)}
      </div>}
      </div>
    </details>}
      </fieldset>

      {plan.status === "draft" && (
        <div className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4 sm:flex-row sm:justify-end">
          <button type="button" className={button} disabled={pending || !hasUnsavedChanges} onClick={saveDraft}><Save aria-hidden="true" className="size-4" /> Guardar cambios</button>
          <button type="button" className={primary} disabled={pending} onClick={saveAndPublish}>Guardar y publicar <ArrowRight aria-hidden="true" className="size-4" /></button>
        </div>
      )}

      <Dialog open={picker !== null} onOpenChange={open => { if (!open) setPicker(null); }}>
        <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-2xl border-border bg-card p-4 text-card-foreground sm:max-w-xl sm:p-6">
          <DialogTitle className="pr-8 text-xl">Agregar ejercicios</DialogTitle>
          <DialogDescription>{picker ? draft.days[picker.di]?.blocks[picker.bi]?.title : ""} · Seleccioná uno o varios ejercicios de tu biblioteca.</DialogDescription>
          <div className="relative">
            <Search aria-hidden="true" className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input type="search" aria-label="Buscar ejercicios" placeholder="Buscar ejercicio..." value={exerciseSearch} onChange={e => setExerciseSearch(e.target.value)} className={field + " pl-10"} />
          </div>
          <div className="max-h-[38dvh] min-h-0 space-y-2 overflow-y-auto p-0.5">
            {filteredExercises.length === 0 && <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">{exercises.length ? "No encontramos ejercicios con ese nombre." : "Tu biblioteca todavía no tiene ejercicios."}</p>}
            {filteredExercises.map(ex => (
              <label key={ex.id} className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border p-2.5 ${chosenIds.includes(ex.id) ? "border-primary/40 bg-primary/10" : "border-border bg-background/50"}`}>
                <input type="checkbox" className="size-4 shrink-0 accent-primary" checked={chosenIds.includes(ex.id)} onChange={e => setChosenIds(ids => e.target.checked ? [...ids, ex.id] : ids.filter(id => id !== ex.id))} />
                {ex.imageUrl ? <img src={ex.imageUrl} alt="" loading="lazy" className="size-10 shrink-0 rounded-lg bg-muted object-contain" /> : <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><Dumbbell aria-hidden="true" className="size-4" /></span>}
                <span className="min-w-0 flex-1 break-words text-sm font-medium">{ex.name}</span>
              </label>
            ))}
          </div>
          <div className="flex flex-col gap-2 border-t border-border pt-3 sm:flex-row">
            <button type="button" className={button + " flex-1"} disabled={!editable || pending || !picker} onClick={() => {
              if (!picker || !draft.days[picker.di]?.blocks[picker.bi]) return;
              updateBlock(picker.di, picker.bi, b => ({ ...b, items: [...b.items, blank(plan.durationWeeks)] }));
              setPicker(null);
            }}>Agregar manualmente</button>
            <button type="button" className={primary + " flex-1"} disabled={!chosenIds.length || pending || !editable} onClick={addSelectedExercises}><Plus aria-hidden="true" className="size-4" /> Agregar {chosenIds.length || ""} {chosenIds.length === 1 ? "ejercicio" : "ejercicios"}</button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
