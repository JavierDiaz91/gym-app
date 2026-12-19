"use client";

import { useEffect, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, FileSpreadsheet, RefreshCw, Users, UserCheck } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { attendanceToday, shiftAttendanceDate, validAttendanceFilter, ATTENDANCE_PAGE_SIZES, type AttendanceFilter, type AttendanceHistory } from "@/lib/attendance-management";
import { getAttendanceHistory, exportAttendanceHistory } from "./actions";

export function AttendanceHistoryPanel({ revision }: { revision: number }) {
  const [filter, setFilter] = useState<AttendanceFilter>(() => { const today = attendanceToday(); return { from: today, to: today, query: "" }; });
  const [draft, setDraft] = useState(filter);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(10);
  const [reload, setReload] = useState(0);
  const [data, setData] = useState<AttendanceHistory | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");
  const today = attendanceToday();

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    setExportError("");
    getAttendanceHistory(filter, page, size).then(result => {
      if (!active) return;
      if (!result.success) { setError(result.error); setData(null); return; }
      const last = Math.max(1, Math.ceil(result.data.total / size));
      if (page > last) { setPage(last); return; }
      setData(result.data);
    }).catch(() => { if (active) { setError("No se pudo cargar el historial."); setData(null); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [filter, page, size, revision, reload]);

  const apply = (next: AttendanceFilter) => {
    if (!validAttendanceFilter(next)) {
      setFormError("Seleccioná fechas válidas, sin fechas futuras, con un período máximo de 366 días.");
      return;
    }
    setFormError("");
    setExportError("");
    setDraft(next);
    setPage(1);
    setFilter({ ...next });
  };
  const preset = (days: number) => {
    const now = attendanceToday();
    apply({ from: shiftAttendanceDate(now, 1 - days), to: now, query: draft.query });
  };
  const download = async () => {
    if (exporting || loading) return;
    setExporting(true);
    setExportError("");
    try {
      const result = await exportAttendanceHistory(filter);
      if (!result.success) { setExportError(result.error); return; }
      const url = URL.createObjectURL(new Blob([result.csv], { type: "text/csv;charset=utf-8" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = result.filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { setExportError("No se pudo descargar el archivo."); }
    finally { setExporting(false); }
  };
  const total = data?.total ?? 0;
  const lastPage = Math.max(1, Math.ceil(total / size));
  const dirty = JSON.stringify(draft) !== JSON.stringify(filter);

  return (
    <section id="historial" aria-labelledby="attendance-history-title" className="scroll-mt-24 space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {[
          { label: "Ingresos registrados hoy", value: data?.visitsToday, icon: UserCheck },
          { label: "Socios que asistieron hoy", value: data?.uniqueToday, icon: Users },
        ].map(({ label, value, icon: Icon }) => (
          <Card key={label} className="rounded-2xl border bg-card">
            <CardContent className="flex items-center justify-between gap-3 p-5">
              <div><p className="text-sm text-muted-foreground">{label}</p><p className="mt-2 text-3xl font-semibold tabular-nums">{value ?? "—"}</p></div>
              <div className="rounded-xl bg-primary/10 p-3 text-primary"><Icon className="size-5" aria-hidden="true"/></div>
            </CardContent>
          </Card>
        ))}
      </div>
      <Card className="rounded-2xl">
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 px-4 sm:px-6">
          <div className="min-w-0">
            <CardTitle id="attendance-history-title">Historial de asistencias</CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">Ingresos registrados correctamente · hora argentina.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" type="button" size="sm" disabled={loading} onClick={() => setReload(r => r + 1)}><RefreshCw className="size-4" aria-hidden="true"/>Actualizar</Button>
            <Button variant="outline" type="button" size="sm" disabled={loading || exporting || dirty || !!error || !data || !total} onClick={download}><FileSpreadsheet className="size-4 text-primary" aria-hidden="true"/>{exporting ? "Exportando..." : "Exportar CSV (Excel)"}</Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 px-4 sm:px-6">
          <div className="flex flex-wrap items-center gap-2" aria-label="Períodos rápidos">
            {[{ label: "Hoy", days: 1 }, { label: "Últimos 7 días", days: 7 }, { label: "Últimos 30 días", days: 30 }].map(p => {
              const selected = filter.to === today && filter.from === shiftAttendanceDate(today, 1 - p.days);
              return <Button key={p.days} type="button" size="sm" variant={selected ? "default" : "outline"} aria-pressed={selected} onClick={() => preset(p.days)}>{p.label}</Button>;
            })}
          </div>
          <form onSubmit={event => { event.preventDefault(); apply(draft); }} className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.85fr)_minmax(0,0.85fr)_auto]">
            <label className="block min-w-0 text-sm font-medium">Socio
              <Input className="mt-1.5" maxLength={120} placeholder="Nombre, DNI, email o ID" value={draft.query} onChange={e => setDraft(d => ({ ...d, query: e.target.value }))}/>
            </label>
            <label className="block min-w-0 text-sm font-medium">Desde
              <Input className="mt-1.5" type="date" required min="2000-01-01" max={draft.to || today} value={draft.from} onChange={e => setDraft(d => ({ ...d, from: e.target.value }))}/>
            </label>
            <label className="block min-w-0 text-sm font-medium">Hasta
              <Input className="mt-1.5" type="date" required min={draft.from || "2000-01-01"} max={today} value={draft.to} onChange={e => setDraft(d => ({ ...d, to: e.target.value }))}/>
            </label>
            <Button type="submit" className="gap-2"><CalendarDays className="size-4" aria-hidden="true"/>Filtrar</Button>
          </form>
          {dirty && <p className="text-xs text-muted-foreground">Aplicá los filtros para actualizar el listado y habilitar la exportación.</p>}
          {formError && <p role="alert" className="text-sm text-destructive">{formError}</p>}
          {exportError && <p role="alert" className="text-sm text-destructive">{exportError}</p>}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p aria-live="polite" className="text-sm text-muted-foreground">{loading ? "Cargando asistencias..." : error ? "Historial no disponible" : total + " ingresos encontrados"}</p>
            <label className="flex items-center gap-2 text-sm text-muted-foreground">Mostrar
              <select className="rounded-lg border bg-background px-2 py-1.5 text-foreground" value={size} onChange={e => { setPage(1); setSize(Number(e.target.value)); }}>
                {ATTENDANCE_PAGE_SIZES.map(n => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
          </div>
          {error ? <p role="alert" className="rounded-xl border border-destructive/30 p-4 text-sm text-destructive">{error}</p>
            : loading ? <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">Cargando historial...</p>
            : !data?.rows.length ? <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">No hay ingresos registrados con estos filtros.</p>
            : <div className="overflow-x-auto">
              <table className="w-full min-w-[500px] text-left text-sm">
                <thead className="border-b text-xs text-muted-foreground"><tr><th scope="col" className="py-3 pr-3">Socio</th><th scope="col" className="py-3 pr-3">Fecha</th><th scope="col" className="py-3 pr-3">Hora</th><th scope="col" className="py-3">Estado</th></tr></thead>
                <tbody className="divide-y divide-border">{data.rows.map(row => (
                  <tr key={row.id}>
                    <td className="py-3 pr-3"><p className="font-medium">{row.name}</p><p className="text-xs text-muted-foreground">Socio #{row.memberId}</p></td>
                    <td className="whitespace-nowrap py-3 pr-3">{row.date}</td><td className="whitespace-nowrap py-3 pr-3 tabular-nums">{row.time}</td>
                    <td className="py-3"><span className="rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">Registrado</span></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
            <p className="text-xs text-muted-foreground">{!loading && !error && total ? `Mostrando ${(page - 1) * size + 1}–${Math.min(page * size, total)} de ${total}` : ""}</p>
            <div className="ml-auto flex items-center gap-2">
              <Button variant="outline" size="icon" aria-label="Página anterior" disabled={loading || !!error || page <= 1} onClick={() => setPage(p => p - 1)}><ChevronLeft className="size-4"/></Button>
              <span className="text-xs tabular-nums text-muted-foreground">{Math.min(page, lastPage)} / {lastPage}</span>
              <Button variant="outline" size="icon" aria-label="Página siguiente" disabled={loading || !!error || page >= lastPage} onClick={() => setPage(p => p + 1)}><ChevronRight className="size-4"/></Button>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">Exportación del período filtrado completo (hasta 10.000 ingresos). No se incluyen intentos rechazados.</p>
        </CardContent>
      </Card>
    </section>
  );
}
