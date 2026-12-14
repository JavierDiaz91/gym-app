"use client";

import { useState, type ReactNode } from "react";
import { Search, ChevronLeft, ChevronRight } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

type HistoryRow = { id: string; search: string; desktop: ReactNode; mobile: ReactNode };
const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

export function PaymentsHistory({ rows }: { rows: HistoryRow[] }) {
  const [query, setQuery] = useState("");
  const [size, setSize] = useState(10);
  const [page, setPage] = useState(1);
  const terms = normalize(query).split(/\s+/).filter(Boolean);
  const filtered = rows.filter(row => terms.every(term => normalize(row.search).includes(term)));
  const perPage = size || Math.max(1, filtered.length);
  const pages = Math.max(1, Math.ceil(filtered.length / perPage));
  const current = Math.min(page, pages);
  const start = (current - 1) * perPage;
  const visible = filtered.slice(start, start + perPage);
  const empty = rows.length ? "No se encontraron pagos." : "No hay pagos disponibles en el historial.";

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-md">
          <Search aria-hidden="true" className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input aria-label="Buscar pagos" placeholder="Buscar socio, DNI, plan o medio..." className="pl-9" value={query} onChange={e => { setQuery(e.target.value); setPage(1); }} />
        </div>
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          Mostrar
          <select className="h-9 rounded-md border bg-background px-3 text-foreground" value={size} onChange={e => { setSize(Number(e.target.value)); setPage(1); }}>
            {[10, 25, 50, 100, 0].map(n => <option key={n} value={n}>{n || "Todos"}</option>)}
          </select>
        </label>
      </div>
      <div className="hidden lg:block">
        <Table>
          <TableHeader><TableRow>
            <TableHead>Fecha</TableHead><TableHead>Socio</TableHead><TableHead>Plan</TableHead><TableHead>Método</TableHead><TableHead className="text-right">Monto</TableHead><TableHead className="text-center">Comprobante</TableHead>
          </TableRow></TableHeader>
          <TableBody>{visible.length ? visible.map(row => row.desktop) : <TableRow><TableCell colSpan={6} className="py-8 text-center text-muted-foreground">{empty}</TableCell></TableRow>}</TableBody>
        </Table>
      </div>
      <div className="grid gap-3 lg:hidden">{visible.length ? visible.map(row => row.mobile) : <p className="py-6 text-center text-sm text-muted-foreground">{empty}</p>}</div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <p aria-live="polite" className="text-sm text-muted-foreground">Mostrando {filtered.length ? start + 1 : 0}–{Math.min(start + perPage, filtered.length)} de {filtered.length} registros</p>
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="sm" aria-label="Página anterior" disabled={current <= 1} onClick={() => setPage(current - 1)}><ChevronLeft className="size-4" /></Button>
          <span className="text-sm tabular-nums">{current} / {pages}</span>
          <Button type="button" variant="outline" size="sm" aria-label="Página siguiente" disabled={current >= pages} onClick={() => setPage(current + 1)}><ChevronRight className="size-4" /></Button>
        </div>
      </div>
    </div>
  );
}
