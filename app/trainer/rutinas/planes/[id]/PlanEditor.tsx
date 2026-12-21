"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { saveTrainingPlanDraft, publishTrainingPlan, duplicateTrainingPlan, assignTrainingPlan, type PlanDraft, type PlanDay, type PlanBlock, type PlanItem, type CircuitWeek, type Prescription } from "../actions";

type Plan = { id: number; title: string; description: string; durationWeeks: number; status: string; draft: PlanDraft };
const field = "w-full rounded-lg border bg-background px-3 py-2 text-sm";
const button = "rounded-lg border px-3 py-2 text-sm disabled:opacity-50";
const compactField = "w-full min-w-0 rounded-md border border-border bg-background px-2 py-2 text-sm focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-80";
const exerciseGrid = "grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-[minmax(0,1fr)_minmax(54px,80px)_minmax(64px,100px)_minmax(60px,88px)_minmax(48px,70px)] lg:items-center";
const blockLabels: Record<PlanBlock["type"], string> = { warmup: "Entrada en calor", main: "Principal", circuit: "Circuito", cooldown: "Vuelta a la calma", custom: "Otro" };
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
  const [details, setDetails] = useState({ title: plan.title, description: plan.description });
  const [week, setWeek] = useState(0);
  const [selectedDay, setSelectedDay] = useState(0);
  const [memberId, setMemberId] = useState(members[0]?.id || 0);
  const [personalize, setPersonalize] = useState(false);
  const [message, setMessage] = useState("");
  const [scope, setScope] = useState<ProgressScope>("main");
  const [repIncrement, setRepIncrement] = useState(0);
  const [rirIncrement, setRirIncrement] = useState(0);
  const [deload, setDeload] = useState(false);
  const [preview, setPreview] = useState<PlanDraft | null>(null);
  const [savedSnapshot, setSavedSnapshot] = useState(() => JSON.stringify({ draft: plan.draft || { days: [] }, details: { title: plan.title, description: plan.description } }));
  const hasUnsavedChanges = plan.status === "draft" && JSON.stringify({ draft, details }) !== savedSnapshot;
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
    updateItem(di, bi, ii, (x) => ({ ...x, prescriptions: x.prescriptions.map((p, i) => i === week ? { ...p, ...patch } : p) }));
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
    setMessage(""); start(async () => {
      const result = await fn();
      setMessage(result.success ? successMessage : result.error || "Error");
      if (result.success) { onSuccess?.(result.id); router.refresh(); }
    });
  }
  const checkExerciseNames = () => {
    for (const [di, day] of draft.days.entries()) {
      for (const [bi, block] of day.blocks.entries()) {
        const ii = block.items.findIndex(item => !item.title.trim());
        if (ii >= 0) {
          setSelectedDay(di);
          setMessage(`Completá el nombre del ejercicio ${ii + 1} de ${block.title || "la sección " + (bi + 1)} (${day.title || "Día " + (di + 1)}).`);
          requestAnimationFrame(() => document.getElementById("exercise-name-" + block.items[ii].key)?.focus());
          return false;
        }
      }
    }
    return true;
  };
  const saveDraft = () => {
    if (!checkExerciseNames()) return;
    const snapshot = JSON.stringify({ draft, details });
    run(() => saveTrainingPlanDraft(plan.id, draft, details), () => setSavedSnapshot(snapshot));
  };
  const saveAndPublish = () => {
    if (!checkExerciseNames()) return;
    if (!window.confirm("¿Finalizar la rutina para poder asignarla a tus alumnos?")) return;
    run(async () => {
      const saved = await saveTrainingPlanDraft(plan.id, draft, details);
      return saved.success ? publishTrainingPlan(plan.id) : saved;
    }, () => router.refresh());
  };
  return <main className="mx-auto max-w-7xl space-y-4 p-3 sm:p-5 md:p-6 text-foreground">
    <Link href="/trainer/rutinas/planes" className="text-sm text-primary">← Volver a mis rutinas</Link>
    <div className="flex flex-wrap justify-between gap-3">
      <div><h1 className="text-2xl font-bold">{plan.title}</h1><p className="text-sm text-muted-foreground">{plan.durationWeeks} semanas · {plan.status === "draft" ? "Borrador" : plan.status === "archived" ? "Archivado" : "Publicado"}{plan.status === "published" && personalize ? " · Personalización para alumno (sin modificar plantilla)" : ""}</p></div>
      <div className="flex flex-wrap gap-2">
        <button className={button} disabled={pending} onClick={() => { if (hasUnsavedChanges && !window.confirm("Hay cambios sin guardar. Se duplicará la última versión guardada. ¿Continuar?")) return; run(() => duplicateTrainingPlan(plan.id), (id) => id && router.push("/trainer/rutinas/planes/" + id)); }}>Duplicar rutina</button>

      </div>
    </div>
    {plan.status === "draft" && <div className="sticky top-2 z-30 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-300 bg-background/95 p-3 shadow-md backdrop-blur dark:border-slate-700" role="region" aria-label="Acciones de la rutina">
      <span className="text-sm font-medium" role="status" aria-live="polite">{pending ? "Guardando..." : hasUnsavedChanges ? "● Cambios sin guardar" : "✓ Cambios guardados"}</span>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={button} disabled={pending || !hasUnsavedChanges} onClick={saveDraft}>{pending ? "Guardando..." : "Guardar cambios"}</button>
        <button type="button" className="rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-black disabled:opacity-50" disabled={pending} onClick={saveAndPublish}>Guardar y finalizar rutina</button>
      </div>
    </div>}
    {plan.status === "draft" && <details className="rounded-xl border bg-muted/10 p-3">
      <summary className="cursor-pointer text-sm font-semibold">Datos de la planificación · {details.title || "Sin nombre"}</summary>
      <div className="mt-3 space-y-3">
      <label className="block text-sm font-semibold">Nombre
        <input className={field + " mt-1"} value={details.title} maxLength={150} disabled={pending} onChange={e => setDetails(prev => ({ ...prev, title: e.target.value }))}/>
      </label>
      <label className="block text-sm font-semibold">Descripción
        <textarea className={field + " mt-1"} value={details.description} maxLength={2000} rows={2} disabled={pending} onChange={e => setDetails(prev => ({ ...prev, description: e.target.value }))}/>
      </label>
      </div>
    </details>}
    {plan.status === "archived" && <p className="rounded-lg border p-3 text-sm text-muted-foreground">Esta rutina está archivada. Las asignaciones existentes se conservan; para volver a asignarla, restaurala desde el listado. También podés duplicarla.</p>}
    {plan.status === "published" && <a href="#asignar-alumno" className="inline-flex rounded-xl bg-primary px-4 py-2 text-sm font-bold text-slate-950">Continuar: asignar a un alumno ↓</a>}
    {plan.status === "published" && <p className="rounded-lg border p-3 text-sm text-muted-foreground">Esta rutina ya está lista para asignar. Si querés modificarla, duplicala; también podés personalizarla para un alumno sin alterar la original.</p>}
    {message && <p role="status" className="rounded-lg border p-3 text-sm">{message}</p>}
    <section className="space-y-3 rounded-2xl border border-slate-300 bg-muted/10 p-4 dark:border-slate-700" aria-label="Seleccionar semana y día">
      <h2 className="text-base font-bold">Organizá tu rutina</h2>
      <div className="flex flex-wrap gap-2 items-center">
      <span className="text-sm font-semibold">Semana:</span>
      <div className="flex min-w-0 max-w-full gap-1.5 overflow-x-auto pb-1">
      {Array.from({ length: plan.durationWeeks }, (_, i) => <button key={i} type="button" className={button + (week === i ? " border-primary text-primary" : "")} aria-pressed={week === i} onClick={() => setWeek(i)}>{i + 1}</button>)}
      </div>
    </div>
    {editable && <details className="rounded-lg border px-3 py-2" aria-label="Progresión semanal avanzada">
      <summary className="cursor-pointer list-item text-sm font-semibold">Progresión semanal (opcional)</summary>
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
        {preview && <button type="button" className="rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-black" onClick={applyProgression}>Aplicar progresión</button>}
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
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-base font-bold">Días de entrenamiento</h2>{editable && <button type="button" className={button} disabled={draft.days.length >= 7} onClick={() => { setSelectedDay(draft.days.length); change({ days: [...draft.days, { title: "Día " + (draft.days.length + 1), modality: "strength", blocks: [] }] }); }}>+ Agregar día</button>}</div>
    {draft.days.length === 0 ? (
      <div role="status" className="rounded-xl border border-dashed border-slate-500/60 bg-slate-900/20 px-5 py-8 text-center dark:bg-slate-900/30">
        <p className="text-base font-semibold">Todavía no agregaste días de entrenamiento</p>
        <p className="mt-2 text-sm text-muted-foreground">Agregá un día para organizar los ejercicios de esta planificación.</p>
        {editable && <button type="button" className={button + " mt-4 border-primary/60 text-primary dark:text-primary"} onClick={() => { setSelectedDay(0); change({ days: [{ title: "Día 1", modality: "strength", blocks: suggestedSections() }] }); }}>+ Crear primer día</button>}
      </div>
    ) : <nav aria-label="Seleccionar día de entrenamiento" className="flex flex-wrap gap-2">
      {draft.days.map((day, di) => <button type="button" key={di} onClick={() => setSelectedDay(di)} aria-current={selectedDay === di ? "step" : undefined} className={`rounded-lg border px-4 py-2 text-sm font-semibold transition-colors ${selectedDay === di ? "border-primary bg-primary/10 text-primary dark:text-primary" : "border-slate-300 hover:bg-muted dark:border-slate-600"}`}>{day.title.trim() === `Día ${di + 1}` ? day.title : `Día ${di + 1} · ${day.title}`}</button>)}
    </nav>}
    </section>
    {draft.days.map((day, di) => selectedDay !== di ? null : <section key={di} className="space-y-3">
      <div className="flex flex-wrap gap-2 items-center">
        <input aria-label="Nombre del día" className={field + " max-w-sm font-semibold"} disabled={!editable} value={day.title} onChange={(e) => updateDay(di, (d) => ({ ...d, title: e.target.value }))}/>
        {editable && <button type="button" className={button + " text-rose-500"} onClick={() => {
          if (!window.confirm("¿Eliminar este día y sus ejercicios?")) return;
          change({ days: draft.days.filter((_, i) => i !== di) });
          setSelectedDay(Math.max(0, di - 1));
        }}>Eliminar día</button>}
      </div>
      {editable && plan.durationWeeks > 1 && <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/5 p-3">
        <p className="text-xs text-muted-foreground">Semana {week + 1} de {plan.durationWeeks} · Copiá los valores de este día sin duplicar ejercicios.</p>
        <button type="button" className={button + " border-primary/60 font-semibold text-primary"} onClick={() => copyDayWeek(di)}>Aplicar configuración a las demás semanas</button>
      </div>}
      {day.blocks.length === 0 && <div className="rounded-xl border border-dashed p-4">
        <p className="text-sm font-semibold">Agregá una sección para empezar</p>
        {editable && <div className="mt-3 flex flex-wrap gap-2">
          {suggestedSections().map(section => <button type="button" key={section.type} className={button + " text-primary"} onClick={() => updateDay(di, d => ({ ...d, blocks: [...d.blocks, section] }))}>+ {section.title}</button>)}
          <button type="button" className={button + " text-primary"} onClick={() => updateDay(di, d => ({ ...d, blocks: [...d.blocks, { title: "Circuito", type: "circuit", items: [] }] }))}>+ Circuito</button>
        </div>}
      </div>}
      {day.blocks.map((block, bi) => <section key={bi} className="rounded-xl border border-border bg-card p-3 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-md bg-primary/10 px-2 py-1 text-xs font-semibold text-primary">{bi + 1}</span>
          <input aria-label="Título de la sección" className={compactField + " flex-1 min-w-[140px] font-semibold"} disabled={!editable} value={block.title} onChange={e => updateBlock(di, bi, b => ({ ...b, title: e.target.value }))}/>
          <span className="text-xs text-muted-foreground">{block.items.length} {block.items.length === 1 ? "ejercicio" : "ejercicios"}</span>
          <label className="text-xs text-muted-foreground"><span className="sr-only">Tipo de entrenamiento</span><select aria-label="Tipo de bloque" disabled={!editable} className={compactField + " w-auto max-w-full"} value={block.type} onChange={e => updateBlock(di, bi, b => ({ ...b, type: e.target.value as PlanBlock["type"] }))}>
            {Object.entries(blockLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
          {editable && <button className={button + " text-rose-400"} onClick={() => { if (window.confirm("¿Eliminar este bloque y todos sus ejercicios?")) updateDay(di, (d) => ({ ...d, blocks: d.blocks.filter((_, i) => i !== bi) })); }}>Eliminar</button>}
        </div>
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
        {block.type === "circuit" && <div className="rounded-xl border border-primary/30 bg-primary/5 p-4 space-y-3">
          <div><h3 className="font-semibold text-sm">Configuración del circuito · Semana {week + 1}</h3><p className="text-xs text-muted-foreground">Los valores se aplican a todos los ejercicios de este bloque. Cada semana tiene su propia configuración.</p></div>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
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
        {block.items.length === 0 && <p className="rounded-lg border border-dashed border-primary/30 p-3 text-xs text-muted-foreground">Esta sección está vacía. Agregá el primer ejercicio con el botón de abajo.</p>}
        {block.items.length > 0 && <div className="hidden lg:grid lg:grid-cols-[minmax(0,1fr)_96px] gap-2 px-2 text-xs font-medium text-muted-foreground">
          <div className={block.type === "circuit" ? "" : exerciseGrid}>
            <span>Ejercicio</span>{block.type !== "circuit" && <><span>Series</span><span>Reps</span><span>Pausa (s)</span><span>RIR</span></>}
          </div><span>Opciones</span>
        </div>}
        {block.items.map((item, ii) => { const rx = item.prescriptions[week] || {}; return <div key={item.key} className="rounded-lg border border-border bg-background/60 p-2 space-y-1">
          <div className="grid gap-2 lg:grid-cols-[minmax(0,1fr)_96px] lg:items-start">
            <div className={block.type === "circuit" ? "grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-1" : exerciseGrid}>
            <label className="min-w-0 col-span-2 sm:col-span-4 lg:col-span-1 text-xs font-medium text-muted-foreground"><span className="lg:sr-only">Nombre del ejercicio</span>
              <input list={`exercise-catalog-${di}-${bi}-${ii}`} id={"exercise-name-" + item.key} aria-label="Nombre del ejercicio" aria-invalid={!item.title.trim() || undefined} className={compactField} disabled={!editable} placeholder="Buscar o escribir ejercicio" value={item.title} title={item.title} onChange={(e) => {
                const name = e.target.value;
                const ex = exercises.find(x => x.name.toLocaleLowerCase() === name.toLocaleLowerCase());
                updateItem(di, bi, ii, current => ({ ...current, title: name, imageUrl: ex?.imageUrl ?? current.imageUrl, instructions: ex?.instructions ?? current.instructions }));
              }}/>
              <datalist id={`exercise-catalog-${di}-${bi}-${ii}`}>{exercises.map(ex => <option key={ex.id} value={ex.name}/>)}</datalist>
            </label>
            {block.type !== "circuit" && <>
            <label className="min-w-0 text-xs font-medium text-muted-foreground"><span className="lg:sr-only">Series</span>
              <input aria-label="Series" type="number" min={0} className={compactField} disabled={!editable} value={rx.sets ?? ""} onChange={e => updateRx(di,bi,ii,{sets:e.target.value === "" ? undefined : Number(e.target.value)})}/>
            </label>
            <label className="min-w-0 text-xs font-medium text-muted-foreground"><span className="lg:sr-only">Reps</span>
              <input aria-label="Repeticiones" className={compactField} disabled={!editable} value={rx.reps ?? ""} onChange={e => updateRx(di,bi,ii,{reps:e.target.value})}/>
            </label>
            <label className="min-w-0 text-xs font-medium text-muted-foreground"><span className="lg:sr-only">Pausa (s)</span>
              <input aria-label="Pausa en segundos" type="number" min={0} className={compactField} disabled={!editable} value={rx.restSeconds ?? ""} onChange={e => updateRx(di,bi,ii,{restSeconds:e.target.value === "" ? undefined : Number(e.target.value)})}/>
            </label>
            <label className="min-w-0 text-xs font-medium text-muted-foreground"><span className="lg:sr-only">RIR</span>
              <input aria-label="RIR" className={compactField} disabled={!editable} placeholder="Ej.: 2" value={rx.rir ?? ""} onChange={e => updateRx(di,bi,ii,{rir:e.target.value})}/>
            </label>
            </>}

            </div>
            <div className="flex flex-wrap items-center justify-between gap-1 lg:justify-end">
              <span className="text-xs tabular-nums text-muted-foreground">#{ii + 1}</span>
              {editable && <button type="button" aria-label={"Quitar " + (item.title || "ejercicio")} title="Quitar ejercicio" className="rounded-md px-2 py-2 text-xs font-medium text-rose-500 hover:bg-rose-500/10" onClick={() => { if (window.confirm("¿Quitar este ejercicio?")) updateBlock(di, bi, b => ({ ...b, items: b.items.filter((_, i) => i !== ii) })); }}>Quitar</button>}
            </div>
          </div>
          <details className="group/exercise">
            <summary className="cursor-pointer rounded-md px-1 py-1 text-xs font-medium text-primary">Más opciones{item.instructions ? " · Con indicaciones" : ""}{item.imageUrl ? " · Con imagen" : ""}</summary>
            <div className="mt-2 space-y-3 border-t pt-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                {item.imageUrl && <img src={item.imageUrl} alt={"Demostración de " + item.title} className="h-16 w-16 rounded-lg border bg-muted object-contain"/>}
                <span className="text-xs text-muted-foreground">Ejercicio {ii + 1} · Semana {week + 1}</span>
          {editable && <div className="flex shrink-0 items-center gap-1" aria-label="Ordenar ejercicios">
            <button type="button" aria-label={"Subir " + (item.title || "ejercicio")} title="Subir ejercicio" disabled={ii === 0} className={button + " disabled:cursor-not-allowed disabled:opacity-30"} onClick={() => updateBlock(di, bi, b => { const items = [...b.items]; [items[ii - 1], items[ii]] = [items[ii], items[ii - 1]]; return { ...b, items }; })}>↑</button>
            <button type="button" aria-label={"Bajar " + (item.title || "ejercicio")} title="Bajar ejercicio" disabled={ii === block.items.length - 1} className={button + " disabled:cursor-not-allowed disabled:opacity-30"} onClick={() => updateBlock(di, bi, b => { const items = [...b.items]; [items[ii], items[ii + 1]] = [items[ii + 1], items[ii]]; return { ...b, items }; })}>↓</button>
          </div>}
              </div>
          {editable && day.blocks.length > 1 && <label className="block text-xs font-medium text-muted-foreground">Mover ejercicio a otro bloque
            <select aria-label={"Mover " + (item.title || "ejercicio") + " a otro bloque"} className={field + " mt-1"} value={bi} onChange={e => moveItem(di, bi, ii, Number(e.target.value))}>
              {day.blocks.map((target, targetIndex) => <option key={targetIndex} value={targetIndex}>{targetIndex + 1}. {target.title || "Bloque sin nombre"}{targetIndex === bi ? " (actual)" : ""}</option>)}
            </select>
          </label>}
          <details className="rounded-lg border border-slate-300 bg-muted/10 p-3 dark:border-slate-700">
            <summary className="cursor-pointer text-sm font-semibold text-cyan-700 dark:text-primary">Indicaciones e imagen (opcional)</summary>
            <div className="mt-3">
          <div className="flex flex-wrap gap-2 items-start">
            <div className="flex-1 space-y-2">

              <select aria-label="Seleccionar ejercicio del catálogo" className={field} disabled={!editable} value="" onChange={(e) => { const ex = exercises.find((x) => x.id === Number(e.target.value)); if (!ex) return; updateItem(di, bi, ii, (current) => ({ ...current, title: ex.name, imageUrl: ex.imageUrl, instructions: ex.instructions, prescriptions: current.prescriptions })); setPreview(null); setMessage("Ejercicio seleccionado. Se conservaron las cargas de todas las semanas; guardá el borrador para confirmar el cambio."); }}>
                <option value="">Elegir de Mis Ejercicios (biblioteca personal)</option>
                {exercises.map((ex) => <option key={ex.id} value={ex.id}>{ex.name}</option>)}
              </select>
              <Link href="/trainer/ejercicios" className="inline-block text-xs font-semibold text-primary underline dark:text-primary">+ Crear o administrar mis ejercicios</Link>
              <details className="rounded-lg border border-slate-300 bg-background p-2 dark:border-slate-700">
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
          {block.type !== "circuit" && <details className="rounded-lg border border-slate-300 bg-muted/10 p-3 dark:border-slate-700">
            <summary className="cursor-pointer text-sm font-semibold">Ajustar series, repeticiones y RIR por semana <span className="font-normal text-muted-foreground">· Opcional</span></summary>
          <div className="mt-3 space-y-3">
            <p className="text-xs text-muted-foreground">Cada columna corresponde a una semana. Podés cambiar series, repeticiones, RIR y descanso sin modificar las otras semanas. Guardá los cambios al terminar.</p>
            <div className="overflow-x-auto rounded-xl border border-slate-300 bg-background dark:border-slate-700">
              <table className="w-full min-w-[600px] border-collapse text-left text-xs sm:text-sm">
                <thead className="bg-slate-100 dark:bg-slate-800">
                  <tr><th scope="col" className="sticky left-0 z-10 bg-slate-100 p-3 font-semibold dark:bg-slate-800">Parámetro</th>{Array.from({ length: plan.durationWeeks }, (_, wi) => <th scope="col" key={wi} className={`p-3 text-center font-semibold ${wi === week ? "bg-cyan-100 text-cyan-800 dark:bg-cyan-950 dark:text-cyan-200" : ""}`}>Semana {wi + 1}</th>)}</tr>
                </thead>
                <tbody>
                  {([["sets","Series"],["reps","Repeticiones"],["rir","RIR"],["restSeconds","Descanso (seg)"],["tempo","Tempo"],["distanceMeters","Distancia (m)"],["durationSeconds","Duración (seg)"],["pace","Ritmo"]] as const).map(([key, label]) => {
                    const show = ["sets","reps","rir","restSeconds"].includes(key) || item.prescriptions.some(p => p[key] !== undefined && p[key] !== null && String(p[key]).trim() !== "");
                    if (!show) return null;
                    const isNumeric = ["sets","restSeconds","distanceMeters","durationSeconds"].includes(key);
                    return <tr key={key} className="border-t border-slate-200 dark:border-slate-700">
                      <th scope="row" className="sticky left-0 z-10 bg-background p-3 font-medium">{label}</th>
                      {Array.from({ length: plan.durationWeeks }, (_, wi) => <td key={wi} className={`p-1.5 ${wi === week ? "bg-cyan-50 dark:bg-cyan-950/40" : ""}`}>
                        <input aria-label={`${label}, semana ${wi + 1}, ${item.title || "ejercicio"}`} className="w-full min-w-20 rounded-md border border-slate-300 bg-background px-2 py-2 text-center text-sm focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary disabled:opacity-70 dark:border-slate-600" disabled={!editable} type={isNumeric ? "number" : "text"} min={isNumeric ? 0 : undefined} value={item.prescriptions[wi]?.[key] ?? ""} onChange={(e) => {
                          const value = isNumeric ? (e.target.value === "" ? undefined : Number(e.target.value)) : e.target.value;
                          updateItem(di, bi, ii, (current) => ({ ...current, prescriptions: Array.from({ length: plan.durationWeeks }, (_, index) => index === wi ? { ...(current.prescriptions[index] || {}), [key]: value } : (current.prescriptions[index] || {})) }));
                        }}/>
                      </td>)}
                    </tr>;
                  })}
                </tbody>
              </table>
            </div>
            <details className="rounded-lg border border-slate-300 p-3 dark:border-slate-700">
              <summary className="cursor-pointer text-sm font-medium">Notas por semana</summary>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {Array.from({ length: plan.durationWeeks }, (_, wi) => <label key={wi} className="space-y-1 text-xs font-medium">Semana {wi + 1}
                  <textarea className={field} disabled={!editable} rows={2} value={item.prescriptions[wi]?.notes || ""} placeholder="Observaciones para esta semana" onChange={(e) => updateItem(di, bi, ii, (current) => ({ ...current, prescriptions: Array.from({ length: plan.durationWeeks }, (_, index) => index === wi ? { ...(current.prescriptions[index] || {}), notes: e.target.value } : (current.prescriptions[index] || {})) }))}/>
                </label>)}
              </div>
            </details>
          </div>
          </details>}
            </div>
          </details>
        </div>; })}
        {editable && <div className="flex flex-wrap gap-2 items-center">
          <button type="button" className="rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-black disabled:opacity-50" onClick={() => {
            const item = blank(plan.durationWeeks);
            updateBlock(di, bi, b => ({ ...b, items: [...b.items, item] }));
            requestAnimationFrame(() => document.getElementById("exercise-name-" + item.key)?.focus());
          }}>+ Agregar ejercicio</button>
          {exercises.length > 0 && <select aria-label="Agregar ejercicio desde mi biblioteca" className={field + " max-w-xs"} value="" onChange={(e) => {
            const ex = exercises.find(x => x.id === Number(e.target.value));
            if (!ex) return;
            updateBlock(di, bi, b => ({ ...b, items: [...b.items, { ...blank(plan.durationWeeks), title: ex.name, imageUrl: ex.imageUrl, instructions: ex.instructions }] }));
          }}>
            <option value="">+ Desde Mis Ejercicios...</option>
            {exercises.map(ex => <option key={ex.id} value={ex.id}>{ex.name}</option>)}
          </select>}
        </div>}
      </section>)}
      {editable && <div className="flex flex-wrap gap-2">
        <button type="button" className={button + " border-primary/60 text-primary"} onClick={() => updateDay(di, d => ({ ...d, blocks: [...d.blocks, { title: "Nueva sección", type: "custom", items: [] }] }))}>+ Sección personalizada</button>
        {day.blocks.length > 0 && <select aria-label="Agregar sección por tipo" className={field + " max-w-xs"} value="" onChange={e => {
          const type = e.target.value as PlanBlock["type"];
          if (!type || !Object.prototype.hasOwnProperty.call(blockLabels, type)) return;
          updateDay(di, d => ({ ...d, blocks: [...d.blocks, { title: blockLabels[type], type, items: [] }] }));
        }}>
          <option value="">+ Agregar sección por tipo</option>
          {Object.entries(blockLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>}
      </div>}
    </section>)}
    {plan.status === "published" && <section id="asignar-alumno" className="rounded-xl border border-primary/30 bg-primary/5 p-5 space-y-3">
      <p className="text-xs font-bold uppercase tracking-wider text-primary">Paso 3 de 3</p><h2 className="text-lg font-bold">Asignar a alumnos</h2>
      <p className="text-sm text-muted-foreground">Elegí el alumno que va a recibir esta rutina. La asignación no modifica la rutina original.</p>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={personalize} onChange={(e) => { setPersonalize(e.target.checked); setDraft(structuredClone(plan.draft)); setPreview(null); setSelectedDay(0); }}/> Personalizar ejercicios y cargas para este alumno antes de asignar</label>
      <select aria-label="Alumno" className={field} value={memberId} onChange={(e) => setMemberId(Number(e.target.value))}>{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
      <button className={button} disabled={pending || !memberId} onClick={() => { if (personalize && !checkExerciseNames()) return; run(() => assignTrainingPlan(plan.id, memberId, personalize ? draft : undefined), () => { setPersonalize(false); setDraft(structuredClone(plan.draft)); setPreview(null); setSelectedDay(0); }, `Rutina asignada correctamente a ${members.find(m => m.id === memberId)?.name || "este alumno"}.`); }}>Confirmar asignación</button>
    </section>}
  </main>;
}

