"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AlertCircle, Calculator, Loader2, Save, Wallet } from "lucide-react";
import {
  argentinaBillingDate, DEFAULT_BILLING_POLICY, simulateBillingPolicy, validateBillingPolicy,
  type BillingMode, type BillingPolicy, type SurchargeMode,
} from "@/lib/gym-billing-policy";

const URL = "/api/admin/gym-settings/billing-policy";
const selectClass = "flex h-10 w-full rounded-md border bg-background px-3 text-sm";
const ars = (cents: number) => (cents / 100).toLocaleString("es-AR", { style: "currency", currency: "ARS" });
function cents(value: string): number {
  if (!/^\d+(?:[.,]\d{1,2})?$/.test(value)) return NaN;
  const [whole, fraction = ""] = value.replace(",", ".").split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}
type Fields = {
  billingMode: BillingMode; dueDay: string; graceDays: string; surchargeMode: SurchargeMode;
  fee: string; percent: string; cap: string;
};
function fields(p: BillingPolicy): Fields {
  return { billingMode: p.billingMode, dueDay: String(p.dueDay), graceDays: String(p.graceDays),
    surchargeMode: p.surchargeMode, fee: String(p.surchargeCents / 100),
    percent: String(p.rateBasisPoints / 100), cap: String(p.capCents / 100) };
}
function toPolicy(f: Fields) {
  return validateBillingPolicy({
    billingMode: f.billingMode, dueDay: f.billingMode === "rolling" ? 1 : f.dueDay.trim() === "" ? NaN : Number(f.dueDay),
    graceDays: f.surchargeMode === "none" ? 0 : f.graceDays.trim() === "" ? NaN : Number(f.graceDays),
    surchargeMode: f.surchargeMode,
    surchargeCents: f.surchargeMode === "daily" || f.surchargeMode === "fixed" ? cents(f.fee) : 0,
    rateBasisPoints: f.surchargeMode === "percent" ? cents(f.percent) : 0,
    capCents: f.surchargeMode === "none" ? 0 : cents(f.cap),
  });
}

export default function BillingPolicyDraft() {
  const [f, setF] = useState(() => fields(DEFAULT_BILLING_POLICY));
  const [revision, setRevision] = useState(0);
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reload, setReload] = useState(0);
  const [price, setPrice] = useState("30000");
  const [start, setStart] = useState(() => argentinaBillingDate());
  const [payment, setPayment] = useState(() => argentinaBillingDate());
  const change = <K extends keyof Fields>(key: K, v: Fields[K]) => {
    setF(prev => ({ ...prev, [key]: v })); setNotice("");
  };

  useEffect(() => {
    let live = true;
    setLoading(true); setReady(false); setNotice(""); setError("");
    fetch(URL, { cache: "no-store" }).then(async res => {
      const result = await res.json();
      if (!res.ok || !result.success || !result.data) throw new Error(result.error || "No se pudo cargar.");
      const policy = validateBillingPolicy(result.data.policy);
      if (!Number.isSafeInteger(result.data.revision) || result.data.revision < 0) throw new Error("Versión inválida.");
      if (live) { setF(fields(policy)); setRevision(result.data.revision); setReady(true); }
    }).catch(err => { if (live) setError(err instanceof Error ? err.message : "No se pudo cargar."); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [reload]);

  let preview: ReturnType<typeof simulateBillingPolicy> | null = null;
  let previewError = "";
  try { preview = simulateBillingPolicy(toPolicy(f), cents(price), start, payment); }
  catch (err) { previewError = err instanceof Error ? err.message : "Revisá los datos del ejemplo."; }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!ready || saving) return;
    setSaving(true); setError(""); setNotice("");
    try {
      const policy = toPolicy(f);
      const res = await fetch(URL, { method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ revision, policy }) });
      const result = await res.json();
      if (!res.ok || !result.success || result.data?.revision !== revision + 1)
        throw new Error(result.error || "No se pudo confirmar el guardado.");
      setF(fields(validateBillingPolicy(result.data.policy)));
      setRevision(result.data.revision);
      setNotice("Borrador guardado. No se modificaron cuotas, pagos ni vencimientos reales.");
    } catch (err) { setError(err instanceof Error ? err.message : "No se pudo guardar."); }
    finally { setSaving(false); }
  }

  return (
    <Card className="border-border">
      <CardHeader>
        <CardTitle className="flex items-center gap-3 text-lg"><span className="rounded-xl bg-primary/10 p-2.5 text-primary"><Wallet className="size-5" /></span>Políticas de facturación y cobranza</CardTitle>
        <CardDescription>Configurá y simulá reglas para nuevas membresías mensuales de tu gimnasio.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="flex gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm" role="status">
          <AlertCircle className="mt-0.5 size-5 shrink-0 text-amber-500" />
          <div><strong>Modo de prueba · sin impacto financiero</strong><p className="mt-1 text-muted-foreground">Guardar solo registra un borrador. Los socios, cuotas, vencimientos, cobros presenciales y Mercado Pago siguen usando las reglas actuales.</p></div>
        </div>
        {error && <div role="alert" className="rounded-lg border border-destructive/40 p-3 text-sm text-destructive">{error}</div>}
        {notice && <div role="status" className="rounded-lg border border-primary/40 p-3 text-sm text-primary">{notice}</div>}
        {loading ? <div className="flex gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Cargando borrador…</div>
        : !ready ? <Button variant="outline" onClick={() => setReload(v => v + 1)}>Reintentar</Button>
        : <div className="grid gap-5 xl:grid-cols-2">
          <form onSubmit={save} className="space-y-5">
            <fieldset disabled={saving} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="billing-mode">Modalidad de facturación</Label>
                <select id="billing-mode" className={selectClass} value={f.billingMode} onChange={e => change("billingMode", e.target.value as BillingMode)}>
                  <option value="rolling">Desde la fecha de alta (actual)</option>
                  <option value="calendar_full">Mes calendario · cuota completa</option>
                  <option value="calendar_prorated">Mes calendario · primera cuota proporcional</option>
                </select>
                <p className="text-xs text-muted-foreground">El día de pago y el fin del período son conceptos independientes.</p>
              </div>
              {f.billingMode !== "rolling" && <div className="space-y-2">
                <Label htmlFor="billing-due">Día límite de pago (1–31)</Label>
                <Input id="billing-due" type="number" min={1} max={31} step={1} required value={f.dueDay} onChange={e => change("dueDay", e.target.value)} />
                <p className="text-xs text-muted-foreground">Si el mes no tiene ese día, se usa el último. Para un alta posterior al día límite, se usa la fecha de alta.</p>
              </div>}
              <div className="space-y-2">
                <Label htmlFor="surcharge-mode">Recargo por atraso</Label>
                <select id="surcharge-mode" className={selectClass} value={f.surchargeMode} onChange={e => change("surchargeMode", e.target.value as SurchargeMode)}>
                  <option value="none">Sin recargos</option>
                  <option value="fixed">Importe fijo por atraso</option>
                  <option value="daily">Importe por día de atraso</option>
                  <option value="percent">Porcentaje único de la cuota</option>
                </select>
              </div>
              {f.surchargeMode !== "none" && <>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-2"><Label htmlFor="billing-grace">Días de tolerancia</Label><Input id="billing-grace" type="number" min={0} max={31} step={1} required value={f.graceDays} onChange={e => change("graceDays", e.target.value)} /></div>
                  {f.surchargeMode === "percent" ? <div className="space-y-2"><Label htmlFor="billing-percent">Porcentaje (%)</Label><Input id="billing-percent" inputMode="decimal" required value={f.percent} onChange={e => change("percent", e.target.value)} /></div>
                    : <div className="space-y-2"><Label htmlFor="billing-fee">Importe del recargo (ARS)</Label><Input id="billing-fee" inputMode="decimal" required value={f.fee} onChange={e => change("fee", e.target.value)} /></div>}
                </div>
                <div className="space-y-2"><Label htmlFor="billing-cap">Tope obligatorio del recargo (ARS)</Label><Input id="billing-cap" inputMode="decimal" required value={f.cap} onChange={e => change("cap", e.target.value)} />
                  <p className="text-xs text-muted-foreground">No se acumulan intereses sobre intereses. Los días de tolerancia no se cobran.</p>
                </div>
              </>}
            </fieldset>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit" disabled={saving}>{saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Guardar borrador</Button>
              <Button type="button" variant="outline" disabled={saving} onClick={() => { if (window.confirm("¿Recargar el último borrador guardado? Se perderán los cambios sin guardar.")) setReload(v => v + 1); }}>Recargar</Button>
              <span className="text-xs text-muted-foreground">{revision === 0 ? "Sin borrador guardado" : `Revisión ${revision}`}</span>
            </div>
          </form>
          <section className="space-y-4 rounded-xl border bg-muted/20 p-4" aria-label="Simulador de cobranza">
            <h3 className="flex items-center gap-2 font-semibold"><Calculator className="size-5 text-primary" />Simulador de una cuota mensual</h3>
            <div className="space-y-2"><Label htmlFor="preview-price">Cuota de ejemplo (ARS)</Label><Input id="preview-price" inputMode="decimal" value={price} onChange={e => setPrice(e.target.value)} /></div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-2"><Label htmlFor="preview-start">Inicio</Label><Input id="preview-start" type="date" value={start} onChange={e => setStart(e.target.value)} /></div>
              <div className="space-y-2"><Label htmlFor="preview-paid">Fecha de pago</Label><Input id="preview-paid" type="date" min={start} value={payment} onChange={e => setPayment(e.target.value)} /></div>
            </div>
            {preview ? <div className="space-y-2 rounded-xl border bg-background p-4 text-sm">
              <div className="flex justify-between gap-2"><span>Período (fin exclusivo)</span><strong>{preview.startDate} → {preview.endDate}</strong></div>
              <div className="flex justify-between gap-2"><span>Fecha límite de pago</span><strong>{preview.dueDate}</strong></div>
              <div className="flex justify-between gap-2"><span>Días de atraso facturables</span><strong>{preview.chargeableDays}</strong></div>
              <div className="flex justify-between"><span>Cuota</span><strong>{ars(preview.principalCents)}</strong></div>
              <div className="flex justify-between"><span>Recargo</span><strong>{ars(preview.surchargeCents)}</strong></div>
              <div className="mt-3 flex items-center justify-between border-t pt-3"><strong>Total de ejemplo</strong><strong className="text-xl text-primary">{ars(preview.totalCents)}</strong></div>
              {preview.afterPeriod && <p className="text-xs text-amber-500">El pago simulado es posterior al período. No representa una autorización de pago ni una renovación.</p>}
            </div> : <p role="status" className="text-sm text-muted-foreground">{previewError}</p>}
          </section>
        </div>}
      </CardContent>
    </Card>
  );
}
