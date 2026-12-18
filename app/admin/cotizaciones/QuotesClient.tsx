"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Calculator, FileText, Download, Plus, RefreshCw, Copy, ArrowLeft, Search, CheckCircle2 } from "lucide-react";
import { createQuoteAction, getQuoteRateAction, changeQuoteStatusAction } from "./actions";
import { allowedTransitions, currency, dateLabel, displayedStatus, quoteNumber, statusLabels, totals, type ExchangeRate, type ModuleOption, type PlanOption, type Quote, type QuoteInput } from "@/lib/commercial-quotes/model";

const inputClass = "mt-1.5 block w-full min-w-0 rounded-lg border border-border bg-background px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40";
const primary = "inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50";
const secondary = "inline-flex items-center justify-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-sm font-medium hover:border-primary/60 disabled:opacity-50";
const panel = "rounded-2xl border border-border bg-card p-4 sm:p-6";
function money(n: number, code: "USD" | "ARS") { return currency(n, code); }
type Form = Omit<QuoteInput, "exchange" | "monthlyUsd" | "setupUsd" | "members" | "trainers"> & { monthlyUsd: string; setupUsd: string; members: string; trainers: string };
function defaults(modules: ModuleOption[]): Form {
  return { customer: "", contact: "", email: "", phone: "", city: "", planId: null, planName: "", members: "", trainers: "", modules: modules.filter(m => m.essential).map(m => m.code), monthlyUsd: "", setupUsd: "0", discount: 0, validity: 15, notes: "" };
}

export default function QuotesClient({ quotes, plans, modules, today }: { quotes: Quote[]; plans: PlanOption[]; modules: ModuleOption[]; today: string }) {
  const router = useRouter();
  const [form, setForm] = useState<Form>(defaults(modules));
  const [open, setOpen] = useState(false);
  const [exchange, setExchange] = useState<ExchangeRate | null>(null);
  const [manual, setManual] = useState(false);
  const [rate, setRate] = useState("");
  const [rateDate, setRateDate] = useState(today);
  const [message, setMessage] = useState(""); 
  const [saved, setSaved] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [pending, start] = useTransition();
  const [rateBusy, setRateBusy] = useState(false);
  const change = <K extends keyof Form>(key: K, value: Form[K]) => setForm(f => ({ ...f, [key]: value }));
  const activeRate = manual ? Number(rate) : exchange?.sale ?? 0;
  const result = totals(Number(form.monthlyUsd) || 0, Number(form.setupUsd) || 0, form.discount, activeRate || 0);
  const rows = useMemo(() => quotes.filter(q => (filter === "all" || displayedStatus(q, today) === filter) && [q.customer, q.contact, quoteNumber(q.id, q.createdDate), q.planName].join(" ").toLowerCase().includes(search.trim().toLowerCase())), [quotes, filter, search, today]);
  function newQuote() { setForm(defaults(modules)); setExchange(null); setManual(false); setRate(""); setRateDate(today); setMessage(""); setSaved(null); setOpen(true); }
  function duplicate(q: Quote) {
    const plan = plans.find(p => p.id === q.planId);
    setForm({ ...defaults(modules), customer: q.customer, contact: q.contact, email: q.email, phone: q.phone, city: q.city, planId: plan?.id ?? null, planName: q.planName, members: q.members === null ? "" : String(q.members), trainers: q.trainers === null ? "" : String(q.trainers), modules: q.modules.filter(code => modules.some(m => m.code === code)), monthlyUsd: String(q.monthlyUsd), setupUsd: String(q.setupUsd), discount: q.discount, validity: q.validity, notes: q.notes });
    setExchange(null); setManual(false); setRate(""); setRateDate(today); setMessage("Nueva propuesta: actualizá la cotización antes de guardar."); setSaved(null); setOpen(true);
  }
  async function refreshRate() {
    setRateBusy(true); setMessage("");
    try {
      const response = await getQuoteRateAction();
      if (response.ok) { setExchange(response.exchange); setManual(false); }
      else { setExchange(null); setMessage(response.error); }
    } catch { setExchange(null); setMessage("No se pudo consultar la cotización."); }
    finally { setRateBusy(false); }
  }
  function save() {
    setMessage(""); setSaved(null);
    const selectedRate = manual ? { sale: Number(rate), date: rateDate, source: "manual" as const, observedAt: "" } : exchange;
    if (!selectedRate || !Number.isFinite(selectedRate.sale) || selectedRate.sale <= 0) { setMessage("Consultá o ingresá el tipo de cambio antes de guardar."); return; }
    start(async () => {
      try {
        const res = await createQuoteAction({ ...form, monthlyUsd: Number(form.monthlyUsd), setupUsd: Number(form.setupUsd), members: form.members === "" ? null : Number(form.members), trainers: form.trainers === "" ? null : Number(form.trainers), exchange: selectedRate });
        if (!res.ok) { setMessage(res.error); return; }
        setSaved(res.id); setOpen(false); setMessage(""); router.refresh();
      } catch { setMessage("No se pudo confirmar el guardado. Revisá el historial antes de reintentar."); }
    });
  }
  return <section className="mx-auto max-w-7xl space-y-5 pb-8">
    <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-primary/20 bg-card p-5 sm:p-7">
      <div className="flex items-center gap-3">
        <div className="rounded-xl border border-primary/20 bg-primary/10 p-3 text-primary"><FileText className="size-6"/></div>
        <div><h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Cotizaciones comerciales</h1><p className="mt-1 text-sm text-muted-foreground">Propuestas en dólares, equivalentes en pesos y seguimiento de clientes.</p></div>
      </div>
      {!open && <button className={primary} onClick={newQuote}><Plus className="size-4"/> Nueva cotización</button>}
      {open && <button className={secondary} disabled={pending || rateBusy} onClick={() => { setOpen(false); setMessage(""); }}><ArrowLeft className="size-4"/> Volver al historial</button>}
    </header>
    {message && <div role="status" className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-foreground">{message}</div>}
    {saved && <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/25 bg-primary/10 p-4"><span className="flex items-center gap-2 text-sm font-semibold"><CheckCircle2 className="size-5 text-primary"/> Cotización guardada.</span><a className={primary} href={"/api/admin/cotizaciones/" + saved + "/pdf"}><Download className="size-4"/> Descargar PDF</a></div>}
    {open ? <form className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_360px]" onSubmit={e => { e.preventDefault(); save(); }}>
      <div className="space-y-4">
        <fieldset className={panel} disabled={pending}>
          <legend className="sr-only">Cliente</legend><h2 className="mb-4 text-lg font-bold">Cliente</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm font-medium sm:col-span-2">Gimnasio o centro *<input className={inputClass} required maxLength={90} value={form.customer} onChange={e => change("customer",e.target.value)} placeholder="Nombre comercial"/></label>
            <label className="text-sm font-medium">Contacto<input className={inputClass} maxLength={80} value={form.contact} onChange={e => change("contact",e.target.value)}/></label>
            <label className="text-sm font-medium">Localidad<input className={inputClass} maxLength={80} value={form.city} onChange={e => change("city",e.target.value)}/></label>
            <label className="text-sm font-medium">Correo<input className={inputClass} type="email" maxLength={100} value={form.email} onChange={e => change("email",e.target.value)}/></label>
            <label className="text-sm font-medium">Teléfono<input className={inputClass} maxLength={45} value={form.phone} onChange={e => change("phone",e.target.value)}/></label>
          </div>
        </fieldset>
        <fieldset className={panel} disabled={pending}>
          <legend className="sr-only">Plan y servicios</legend><h2 className="mb-4 text-lg font-bold">Plan y servicios</h2>
          <label className="text-sm font-medium">Plan SaaS<select className={inputClass} value={form.planId ?? ""} onChange={e => { const p = plans.find(p => p.id === Number(e.target.value)); setForm(f => ({ ...f, planId: p?.id ?? null, planName: p?.name ?? "", members: p?.maxMembers == null ? "" : String(p.maxMembers), trainers: p?.maxTrainers == null ? "" : String(p.maxTrainers) })); }}><option value="">Propuesta personalizada</option>{plans.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          {form.planId === null && <label className="mt-3 block text-sm font-medium">Nombre del plan *<input className={inputClass} required maxLength={80} value={form.planName} onChange={e => change("planName",e.target.value)}/></label>}
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="text-sm font-medium">Cupo de alumnos<input type="number" min="1" max="100000" step="1" className={inputClass} placeholder="Sin límite especificado" value={form.members} onChange={e => change("members",e.target.value)}/></label>
            <label className="text-sm font-medium">Cupo de entrenadores<input type="number" min="1" max="100000" step="1" className={inputClass} placeholder="Sin límite especificado" value={form.trainers} onChange={e => change("trainers",e.target.value)}/></label>
          </div>
          <p className="mt-4 mb-2 text-sm font-semibold">Módulos incluidos</p>
          <div className="grid gap-2 sm:grid-cols-2">{modules.map(m => <label key={m.code} className="flex cursor-pointer items-center gap-2 rounded-lg border p-3 text-sm"><input type="checkbox" className="size-4 accent-primary" checked={m.essential || form.modules.includes(m.code)} disabled={m.essential} onChange={e => change("modules",e.target.checked ? [...form.modules,m.code] : form.modules.filter(x => x !== m.code))}/><span>{m.name}{m.essential && <span className="block text-xs text-muted-foreground">Esencial</span>}</span></label>)}</div>
        </fieldset>
        <fieldset className={panel} disabled={pending}>
          <legend className="sr-only">Precios</legend><h2 className="mb-4 text-lg font-bold">Precios y condiciones</h2>
          <p className="mb-3 text-xs text-muted-foreground">Los valores en USD son comerciales; no modifican los precios vigentes de los planes SaaS.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm font-medium">Abono mensual USD *<input className={inputClass} required type="number" min="0.01" max="100000" step="0.01" value={form.monthlyUsd} onChange={e => change("monthlyUsd",e.target.value)}/></label>
            <label className="text-sm font-medium">Implementación única USD<input className={inputClass} required type="number" min="0" max="100000" step="0.01" value={form.setupUsd} onChange={e => change("setupUsd",e.target.value)}/></label>
            <label className="text-sm font-medium">Descuento mensual (%)<input className={inputClass} type="number" required min="0" max="100" step="1" value={form.discount} onChange={e => change("discount",Number(e.target.value))}/></label>
            <label className="text-sm font-medium">Validez<select className={inputClass} value={form.validity} onChange={e => change("validity",Number(e.target.value))}>{[7,15,30].map(n => <option key={n} value={n}>{n} días</option>)}</select></label>
          </div>
          <div className="mt-4 rounded-xl border border-primary/20 bg-primary/5 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="font-semibold">Dólar billete vendedor BNA</p><a className="text-xs text-primary underline" href="https://www.bna.com.ar/Personas" target="_blank" rel="noreferrer">Ver fuente oficial</a></div><button type="button" className={secondary} disabled={rateBusy || pending} onClick={refreshRate}><RefreshCw className={"size-4 " + (rateBusy ? "animate-spin" : "")}/>{rateBusy ? "Consultando..." : "Consultar BNA"}</button></div>
            {!manual && exchange && <p className="mt-3 text-sm"><strong>{money(exchange.sale,"ARS")}</strong> por USD · {dateLabel(exchange.date)} · Consulta automática</p>}
            {!manual && !exchange && <p className="mt-3 text-xs text-muted-foreground">Todavía no hay cotización verificada.</p>}
            <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={manual} onChange={e => { setManual(e.target.checked); if (e.target.checked && exchange) { setRate(String(exchange.sale)); setRateDate(exchange.date); } }} className="size-4 accent-primary"/> Ingresar manualmente el valor publicado por BNA</label>
            {manual && <div className="mt-2 grid gap-3 sm:grid-cols-2"><label className="text-sm">Pesos por USD<input className={inputClass} required type="number" step="0.01" min="0.01" max="100000" value={rate} onChange={e => setRate(e.target.value)}/></label><label className="text-sm">Fecha publicada<input className={inputClass} required type="date" max={today} value={rateDate} onChange={e => setRateDate(e.target.value)}/></label><p className="text-xs text-muted-foreground sm:col-span-2">Se identificará como carga manual en el PDF.</p></div>}
          </div>
          <label className="mt-4 block text-sm font-medium">Observaciones<textarea className={inputClass} maxLength={350} rows={3} value={form.notes} onChange={e => change("notes",e.target.value)}/></label>
        </fieldset>
      </div>
      <aside className={panel + " xl:sticky xl:top-4"}>
        <div className="mb-4 flex items-center gap-2"><Calculator className="size-5 text-primary"/><h2 className="text-lg font-bold">Resumen</h2></div>
        <p className="truncate text-sm font-semibold">{form.planName || "Plan por definir"}</p>
        <p className="mb-4 text-xs text-muted-foreground">{form.customer || "Cliente por definir"}</p>
        <div className="space-y-3 text-sm">
          <div className="flex justify-between gap-2"><span>Abono mensual</span><strong>{money(result.monthlyNetUsd,"USD")}</strong></div>
          {form.discount > 0 && <p className="text-xs text-muted-foreground">Descuento mensual: {form.discount}%</p>}
          <div className="flex justify-between gap-2"><span>Implementación</span><strong>{money(Number(form.setupUsd)||0,"USD")}</strong></div>
          <div className="rounded-xl border border-primary/20 bg-primary/10 p-4"><p className="text-xs text-muted-foreground">Primer pago estimado</p><p className="my-1 text-2xl font-bold text-primary">{activeRate > 0 ? money(result.monthlyArs + result.setupArs,"ARS") : "—"}</p><p>{money(result.monthlyNetUsd + (Number(form.setupUsd)||0),"USD")}</p></div>
          <p className="text-muted-foreground">Luego {money(result.monthlyNetUsd,"USD")}/mes {activeRate > 0 && "· hoy " + money(result.monthlyArs,"ARS")}.</p>
          <p className="text-xs text-muted-foreground">Equivalentes informativos. Cada liquidación utilizará la regla de conversión acordada. No incluye comisiones de cobros a alumnos.</p>
        </div>
        <button type="submit" className={primary + " mt-5 w-full"} disabled={pending || rateBusy}>{pending ? "Guardando..." : "Guardar y preparar PDF"}</button>
        <p className="mt-2 text-center text-xs text-muted-foreground">No genera facturas ni activa suscripciones.</p>
      </aside>
    </form> : <>
      <div className="grid gap-3 sm:grid-cols-3">{[["Cotizaciones recientes", quotes.length],["Enviadas",quotes.filter(q => displayedStatus(q,today)==="sent").length],["Aceptadas",quotes.filter(q=>q.status==="accepted").length]].map(([label,value]) => <div key={label} className="rounded-xl border bg-card p-4"><p className="text-sm text-muted-foreground">{label}</p><p className="mt-1 text-2xl font-bold">{value}</p></div>)}</div>
      <section className={panel}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-bold">Historial</h2><div className="flex flex-wrap gap-2"><label className="relative"><Search className="absolute left-3 top-3 size-4 text-muted-foreground"/><input className="rounded-lg border bg-background py-2 pl-9 pr-3 text-sm" aria-label="Buscar cotizaciones" placeholder="Buscar cliente..." value={search} onChange={e=>setSearch(e.target.value)}/></label><select className="rounded-lg border bg-background px-3 py-2 text-sm" aria-label="Filtrar por estado" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">Todos los estados</option>{Object.entries(statusLabels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></div></div>
        {!rows.length ? <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">{quotes.length ? "No hay resultados para estos filtros." : "Todavía no hay cotizaciones. Creá tu primera propuesta."}</div> : <div className="space-y-3">{rows.map(q => <article key={q.id} className="grid gap-3 rounded-xl border p-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1.1fr)] lg:items-center">
          <div className="min-w-0"><p className="text-xs text-primary">{quoteNumber(q.id,q.createdDate)}</p><h3 className="break-words font-bold">{q.customer}</h3><p className="text-xs text-muted-foreground">{q.planName} · Vence {dateLabel(q.validUntil)}</p></div>
          <div><p className="font-semibold">{money(q.monthlyNetUsd,"USD")}/mes</p><p className="text-xs text-muted-foreground">{money(q.monthlyArs,"ARS")} al {dateLabel(q.exchange.date)}</p><span className="mt-2 inline-flex rounded-full border px-2 py-1 text-xs font-medium">{statusLabels[displayedStatus(q,today)]}</span></div>
          <div className="flex flex-wrap gap-2 lg:justify-end"><a className={secondary} href={"/api/admin/cotizaciones/"+q.id+"/pdf"}><Download className="size-4"/> PDF</a><button className={secondary} onClick={()=>duplicate(q)} disabled={pending}><Copy className="size-4"/> Duplicar</button>{allowedTransitions(q,today).map(next=><button className={secondary} key={next} disabled={pending} onClick={()=>{ if(!window.confirm("¿Registrar como "+statusLabels[next].toLowerCase()+"? No se activarán servicios.")) return; setMessage(""); start(async()=>{try{const res=await changeQuoteStatusAction(q.id,next);if(!res.ok)setMessage(res.error);else router.refresh();}catch{setMessage("No se pudo actualizar el estado.");}}); }}>{statusLabels[next]}</button>)}</div>
        </article>)}</div>}
        <p className="mt-4 text-xs text-muted-foreground">Últimas 200 cotizaciones. Las propuestas guardadas conservan sus importes; duplicá para crear una nueva versión.</p>
      </section>
    </>}
  </section>;
}
