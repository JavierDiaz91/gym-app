"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { createPlanAction, updatePlanAction } from "@/app/actions";
import { isTraditional, type Plan } from "../membresias/types";

const field = "w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground";

export default function PlanFormDialog({ plan, onClose, onSaved }: { plan: Plan | null; onClose: () => void; onSaved: () => Promise<void> }) {
  const [classes, setClasses] = useState(Boolean(plan?.includes_classes));
  const [limit, setLimit] = useState(String(plan?.weekly_class_limit ?? 0));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || (plan && !isTraditional(plan))) return;
    const data = new FormData(e.currentTarget);
    const name = String(data.get("name") ?? "").trim();
    const price = Number(data.get("price"));
    const months = Number(data.get("durationMonths"));
    if (!name || !Number.isFinite(price) || price < 0 || !Number.isSafeInteger(months) || months < 1) {
      setError("Ingresá un nombre, un precio válido y una duración positiva en meses."); return;
    }
    data.set("name", name);
    data.set("includesClasses", String(classes));
    data.set("weeklyClassLimit", classes ? limit : "0");
    setBusy(true); setError("");
    try {
      const result = plan ? await updatePlanAction(plan.id, data) : await createPlanAction(data);
      if (!result?.success) { setError(result?.error || "No se pudo guardar el plan."); return; }
      await onSaved();
    } catch { setError("No se pudo confirmar el guardado. Revisá el listado antes de reintentar."); }
    finally { setBusy(false); }
  }
  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
    <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto sm:max-w-lg">
      <DialogHeader><DialogTitle>{plan ? "Editar plan" : "Nuevo plan"}</DialogTitle><DialogDescription>Configurá el precio, la duración y los beneficios de la membresía.</DialogDescription></DialogHeader>
      <form onSubmit={submit} className="space-y-4">
        <fieldset disabled={busy} className="space-y-4">
          <div className="space-y-2"><Label htmlFor="plan-name">Nombre del plan</Label><Input id="plan-name" name="name" required defaultValue={plan?.name ?? ""} placeholder="Pase libre mensual" /></div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-2"><Label htmlFor="plan-price">Precio (ARS)</Label><Input id="plan-price" name="price" type="number" min="0" step="0.01" required defaultValue={plan?.price ?? ""} /></div>
            <div className="space-y-2"><Label htmlFor="plan-duration">Duración (meses)</Label><Input id="plan-duration" name="durationMonths" type="number" min="1" step="1" required defaultValue={plan?.duration_months ?? 1} /></div>
          </div>
          <div className="space-y-2"><Label htmlFor="plan-description">Descripción</Label><textarea id="plan-description" name="description" rows={3} className={field} defaultValue={plan?.description ?? ""} /></div>
          <div className="space-y-3 rounded-xl border bg-muted/30 p-4">
            <label className="flex items-center gap-3 text-sm font-medium"><input type="checkbox" checked={classes} onChange={e => setClasses(e.target.checked)} className="size-4 accent-teal-600" /> Incluye clases grupales</label>
            {classes && <div className="space-y-2"><Label htmlFor="plan-limit">Límite semanal</Label><select id="plan-limit" className={field} value={limit} onChange={e => setLimit(e.target.value)}>{[0,1,2,3,4,5,6,7].map(n => <option key={n} value={n}>{n === 0 ? "Sin límite" : `${n} ${n === 1 ? "clase" : "clases"}`}</option>)}</select></div>}
            <p className="text-xs text-muted-foreground">El permiso se valida al reservar; la descripción no otorga acceso a clases.</p>
          </div>
          {plan && <div className="space-y-2"><Label htmlFor="plan-status">Estado</Label><select id="plan-status" name="isActive" className={field} defaultValue={String(plan.is_active)}><option value="true">Activo</option><option value="false">Inactivo</option></select></div>}
        </fieldset>
        {error && <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300">{error}</p>}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><Button type="button" variant="outline" disabled={busy} onClick={onClose}>Cancelar</Button><Button type="submit" disabled={busy}>{busy ? "Guardando..." : plan ? "Guardar cambios" : "Crear plan"}</Button></div>
      </form>
    </DialogContent>
  </Dialog>;
}
