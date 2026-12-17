"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  AlertCircle, ArrowRight, CalendarDays, CheckCircle2,
  ClipboardList, FileText, Plus, Search, Settings2,
} from "lucide-react";
import { createTrainingPlan, type PlanInput } from "./actions";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

type Plan = {
  id: number;
  title: string;
  description: string;
  durationWeeks: number;
  status: string;
  version: number;
};

type Category = {
  id: string;
  dimension: string;
  slug: string;
  label: string;
  origin: string;
};

type Filter = "all" | "draft" | "published";

const dimensions = ["discipline", "objective", "level", "audience"] as const;

const dimensionLabels = {
  discipline: "Disciplina",
  objective: "Objetivo",
  level: "Nivel",
  audience: "Dirigido a",
};

const createInitial = (): PlanInput => ({
  title: "",
  description: "",
  durationWeeks: 4,
  discipline: "",
  objective: "",
  level: "",
  audience: "",
});

const fieldClass =
  "w-full min-w-0 rounded-xl border border-border bg-background px-3 py-3 text-base text-foreground outline-none placeholder:text-muted-foreground focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:opacity-60 sm:text-sm";

const primaryClass =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50";

const secondaryClass =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border bg-background/40 px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50";

export default function PlanesClient({
  plans,
  categories,
  setupError,
}: {
  plans: Plan[];
  categories: Category[];
  setupError?: string;
}) {
  const router = useRouter();

  const [form, setForm] = useState<PlanInput>(createInitial);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [weeksInput, setWeeksInput] = useState("4");

  const byDimension = (dimension: string) =>
    categories.filter((category) => category.dimension === dimension);

  const missingCategories = dimensions.some((dimension) => byDimension(dimension).length === 0);
  const canCreate = !setupError && !missingCategories;
  const duration = Number(weeksInput);
  const validDuration = Number.isInteger(duration) && duration >= 1 && duration <= 52;
  const draftCount = plans.filter((plan) => plan.status === "draft").length;
  const publishedCount = plans.filter((plan) => plan.status === "published").length;

  const normalizedSearch = search.trim().toLocaleLowerCase("es-AR");
  const filteredPlans = plans.filter((plan) =>
    (filter === "all" || plan.status === filter) &&
    (`${plan.title} ${plan.description}`.toLocaleLowerCase("es-AR").includes(normalizedSearch))
  );

  const filters = [
    { key: "all" as const, label: "Todas", value: plans.length, icon: ClipboardList },
    { key: "draft" as const, label: "Borradores", value: draftCount, icon: FileText },
    { key: "published" as const, label: "Publicadas", value: publishedCount, icon: CheckCircle2 },
  ];

  function change<K extends keyof PlanInput>(key: K, value: PlanInput[K]) {
    setForm((previous) => ({ ...previous, [key]: value }));
  }

  function openCreate() {
    if (!canCreate || pending) return;
    setError("");
    setNotice("");
    setShowForm(true);
  }

  function closeCreate() {
    if (pending) return;
    setShowForm(false);
    setError("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !canCreate) return;
    setError("");
    setNotice("");

    if (!form.title.trim() || !validDuration) {
      setError("Ingresá un nombre y una duración válida entre 1 y 52 semanas.");
      return;
    }

    // Conserva la selección automática de categorías del formulario anterior.
    const completed: PlanInput = {
      ...form,
      title: form.title.trim(),
      description: form.description.trim(),
      durationWeeks: duration,
    };

    for (const dimension of dimensions) {
      const options = byDimension(dimension);
      if (!options.some((category) => category.id === completed[dimension])) {
        completed[dimension] = options[0]?.id || "";
      }
    }

    setPending(true);
    try {
      const result = await createTrainingPlan(completed);

      if (!result.success) {
        setError(result.error || "No se pudo crear la planificación.");
        return;
      }

      // No volver a enviar si el alta fue confirmada pero falta el ID.
      setForm(createInitial());
      setWeeksInput("4");
      setShowForm(false);

      if (result.id) {
        router.push(`/trainer/rutinas/planes/${result.id}`);
      } else {
        setNotice("La planificación se creó, pero no pudimos abrirla automáticamente. Buscala en el listado actualizado.");
        setFilter("all");
        setSearch("");
        router.refresh();
      }
    } catch {
      setError("No pudimos confirmar la creación. Revisá el listado antes de volver a intentarlo.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mx-auto w-full min-w-0 max-w-[1440px] space-y-5 text-foreground sm:space-y-6">

      {/* Cabecera y acción principal */}
      <header className="relative isolate overflow-hidden rounded-2xl border border-primary/20 bg-card p-5 sm:p-7">
        <div aria-hidden="true" className="pointer-events-none absolute -right-20 -top-24 -z-10 size-72 rounded-full bg-primary/10 blur-[90px]" />
        <div className="flex min-w-0 flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Planificador deportivo</h1>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">
              Creá, organizá y reutilizá tus planificaciones de entrenamiento.
            </p>
          </div>
          <button type="button" onClick={openCreate} disabled={!canCreate || pending} className={primaryClass + " w-full shrink-0 sm:w-auto"}>
            <Plus aria-hidden="true" className="size-5 shrink-0" />
            Nueva planificación
          </button>
        </div>
      </header>

      {setupError && (
        <div role="alert" className="flex items-start gap-3 rounded-xl border border-amber-500/25 bg-amber-500/10 p-4 text-sm">
          <AlertCircle aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-amber-500" />
          <span>{setupError}</span>
        </div>
      )}

      {!setupError && missingCategories && (
        <div role="alert" className="flex flex-col gap-3 rounded-xl border border-amber-500/25 bg-amber-500/10 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2 text-sm">
            <AlertCircle aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-amber-500" />
            <p>Para crear una planificación necesitás al menos una categoría habilitada de cada tipo.</p>
          </div>
          <Link href="/trainer/mis-categorias" className={secondaryClass + " shrink-0"}>
            <Settings2 aria-hidden="true" className="size-4" />
            Configurar categorías
          </Link>
        </div>
      )}

      {notice && <p role="status" className="rounded-xl border border-primary/25 bg-primary/10 p-4 text-sm">{notice}</p>}

      {/* Contadores utilizables como filtros */}
      <section aria-label="Filtrar planificaciones" className="grid grid-cols-3 gap-2 sm:gap-3">
        {filters.map(({ key, label, value, icon: Icon }) => (
          <button
            key={key}
            type="button"
            aria-pressed={filter === key}
            onClick={() => setFilter(key)}
            className={`min-w-0 rounded-xl border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:p-4 ${filter === key ? "border-primary/40 bg-primary/10" : "border-border bg-card hover:border-primary/30"}`}
          >
            <div className="flex min-w-0 items-center justify-between gap-1">
              <span className="text-xs leading-snug text-muted-foreground sm:text-sm">{label}</span>
              <Icon aria-hidden="true" className="hidden size-5 shrink-0 text-primary sm:block" />
            </div>
            <p className="mt-2 text-2xl font-semibold tabular-nums sm:text-3xl">{value}</p>
          </button>
        ))}
      </section>

      <section aria-labelledby="plans-heading" className="min-w-0 space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h2 id="plans-heading" className="text-lg font-semibold tracking-tight sm:text-xl">Mis planificaciones</h2>
            <p className="mt-1 text-xs text-muted-foreground">{filteredPlans.length} {filteredPlans.length === 1 ? "resultado" : "resultados"}</p>
          </div>
          <div className="relative w-full sm:max-w-xs">
            <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input type="search" aria-label="Buscar planificaciones" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar planificación..." className={fieldClass + " pl-10"} />
          </div>
        </div>

        {filteredPlans.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-card p-8 text-center">
            <ClipboardList aria-hidden="true" className="mx-auto mb-3 size-9 text-primary" />
            <h3 className="font-semibold">{setupError ? "No se pudieron cargar las planificaciones" : plans.length === 0 ? "Todavía no creaste planificaciones" : "No encontramos planificaciones"}</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              {setupError ? "Revisá la configuración del módulo." : plans.length === 0 ? "Empezá con un nombre y la cantidad de semanas." : "Probá con otro nombre o limpiá los filtros."}
            </p>
            {!setupError && (plans.length === 0 ? (
              <button type="button" disabled={!canCreate || pending} onClick={openCreate} className={primaryClass + " mt-4"}>
                <Plus aria-hidden="true" className="size-4" /> Nueva planificación
              </button>
            ) : (
              <button type="button" onClick={() => { setSearch(""); setFilter("all"); }} className={secondaryClass + " mt-4"}>Limpiar filtros</button>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {filteredPlans.map((plan) => (
              <article key={plan.id} className="group flex min-w-0 flex-col rounded-2xl border border-border bg-card p-4 transition-colors hover:border-primary/30 sm:p-5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-primary/15 bg-primary/10 text-primary">
                    <ClipboardList aria-hidden="true" className="size-5" strokeWidth={1.7} />
                  </div>
                  <span className={`rounded-md px-2.5 py-1 text-xs font-medium ${plan.status === "draft" ? "bg-amber-500/10 text-amber-500" : plan.status === "published" ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"}`}>
                    {plan.status === "draft" ? "Borrador" : plan.status === "published" ? "Publicada" : plan.status === "archived" ? "Archivada" : plan.status}
                  </span>
                </div>

                <h3 className="mt-4 break-words text-lg font-semibold leading-snug tracking-tight">{plan.title}</h3>
                <div className="mt-2 flex items-center gap-1.5 text-sm text-muted-foreground">
                  <CalendarDays aria-hidden="true" className="size-4 shrink-0 text-primary" />
                  {plan.durationWeeks} {plan.durationWeeks === 1 ? "semana" : "semanas"}
                </div>

                <p className="mt-3 flex-1 break-words text-sm leading-relaxed text-muted-foreground line-clamp-3">
                  {plan.description || (plan.status === "draft" ? "Completá los días y ejercicios de tu planificación." : "Consultá los días y ejercicios del plan.")}
                </p>

                <Link
                  href={`/trainer/rutinas/planes/${plan.id}`}
                  className={(plan.status === "draft" ? primaryClass : secondaryClass) + " mt-5 w-full justify-between"}
                >
                  {plan.status === "draft" ? "Continuar edición" : "Abrir planificación"}
                  <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
                </Link>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Crear un plan: únicamente nombre y duración en la vista inicial */}
      <Dialog open={showForm && canCreate} onOpenChange={(next) => { if (!next) closeCreate(); }}>
        <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-2xl border-border bg-card p-5 text-card-foreground sm:max-w-xl sm:p-6">
          <DialogTitle className="pr-8 text-xl tracking-tight">Nueva planificación</DialogTitle>
          <DialogDescription>Definí el nombre y la duración. Después agregás los días y ejercicios.</DialogDescription>

          <form onSubmit={submit} className="min-w-0 space-y-5">
            <div>
              <label htmlFor="plan-title" className="mb-2 block text-sm font-semibold">Nombre de la planificación</label>
              <input id="plan-title" required maxLength={150} disabled={pending} value={form.title} onChange={(event) => change("title", event.target.value)} className={fieldClass} placeholder="Ej.: Fuerza inicial" />
            </div>

            <fieldset disabled={pending} className="min-w-0 space-y-2">
              <legend className="text-sm font-semibold">Duración</legend>
              <div className="grid grid-cols-4 gap-2">
                {[1, 4, 8, 12].map((weeks) => (
                  <button type="button" key={weeks} aria-pressed={weeksInput === String(weeks)} onClick={() => setWeeksInput(String(weeks))} className={`flex min-h-12 min-w-0 flex-col items-center justify-center rounded-xl border px-1 py-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${weeksInput === String(weeks) ? "border-primary/50 bg-primary/10 font-semibold text-primary" : "border-border bg-background/50 hover:border-primary/30"}`}>
                    <span className="text-lg font-semibold tabular-nums">{weeks}</span><span className="text-[11px]">{weeks === 1 ? "semana" : "semanas"}</span>
                  </button>
                ))}
              </div>
              <label htmlFor="plan-weeks" className="block text-xs text-muted-foreground">Cantidad de semanas (1 a 52)</label>
              <input id="plan-weeks" type="number" inputMode="numeric" min={1} max={52} step={1} required value={weeksInput} onChange={(event) => setWeeksInput(event.target.value)} className={fieldClass} />
            </fieldset>

            <details className="min-w-0 rounded-xl border border-border bg-background/40 p-3">
              <summary className="cursor-pointer text-sm font-medium text-primary">Más opciones (opcional)</summary>
              <div className="mt-4 space-y-4">
                <div>
                  <label htmlFor="plan-description" className="mb-2 block text-sm font-medium">Descripción</label>
                  <textarea id="plan-description" maxLength={2000} rows={3} disabled={pending} value={form.description} onChange={(event) => change("description", event.target.value)} placeholder="Objetivos e indicaciones generales..." className={fieldClass + " resize-y"} />
                </div>
                <div>
                  <p className="text-sm font-medium">Clasificación</p>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">Si no elegís una categoría, se usará la primera disponible en ese grupo.</p>
                  <div className="mt-3 grid min-w-0 gap-3 sm:grid-cols-2">
                    {dimensions.map((dimension) => {
                      const options = byDimension(dimension);
                      return (
                        <label key={dimension} className="min-w-0 space-y-2 text-sm">
                          <span className="block font-medium">{dimensionLabels[dimension]}</span>
                          <select disabled={pending} value={form[dimension]} onChange={(event) => change(dimension, event.target.value)} className={fieldClass}>
                            <option value="">Automático{options[0] ? ` · ${options[0].label}` : ""}</option>
                            {options.map((category) => <option key={category.id} value={category.id}>{category.label}{options.filter((other) => other.label.trim().toLowerCase() === category.label.trim().toLowerCase()).length > 1 ? ` (${category.origin})` : ""}</option>)}
                          </select>
                        </label>
                      );
                    })}
                  </div>
                </div>
                <Link href="/trainer/mis-categorias" className="inline-flex min-h-9 items-center gap-2 text-sm font-medium text-primary hover:underline">
                  <Settings2 aria-hidden="true" className="size-4" />
                  Administrar categorías
                </Link>
              </div>
            </details>

            {error && <p role="alert" className="rounded-xl border border-rose-500/25 bg-rose-500/10 p-3 text-sm text-rose-500">{error}</p>}

            <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end">
              <button type="button" disabled={pending} onClick={closeCreate} className={secondaryClass}>Cancelar</button>
              <button type="submit" disabled={pending || !form.title.trim() || !validDuration || !canCreate} className={primaryClass}>
                {pending ? "Creando..." : "Crear y agregar ejercicios"}
                <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
