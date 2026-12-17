"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Activity, BarChart3 } from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export type StudentProgressRow = {
  memberId: number;
  week: string;
  completed: number;
  inProgress: number;
  volume: number | null;
  maxLoad: number | null;
};

export type StudentOption = { id: number; name: string };

type Metric = "volume" | "maxLoad" | "completed";

const metricNames: Record<Metric, string> = {
  volume: "Volumen (kg · repeticiones)",
  maxLoad: "Carga máxima (kg)",
  completed: "Sesiones completadas",
};

const formatNumber = (value: number) =>
  new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 }).format(value);

const selectClass =
  "mt-1 block min-h-11 w-full min-w-0 rounded-xl border border-border bg-background px-3 py-2 text-base text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 sm:text-sm";

export default function StudentProgressChart({
  students,
  rows,
}: {
  students: StudentOption[];
  rows: StudentProgressRow[];
}) {
  const [studentId, setStudentId] = useState(students[0]?.id ?? 0);
  const [metric, setMetric] = useState<Metric>("completed");
  const [weeks, setWeeks] = useState(8);

  const points = useMemo(() => {
    const start = new Date();
    start.setUTCHours(0, 0, 0, 0);
    const day = start.getUTCDay();
    start.setUTCDate(start.getUTCDate() - ((day + 6) % 7) - (weeks - 1) * 7);
    const values = new Map(rows.filter(r => r.memberId === studentId).map(r => [r.week.slice(0, 10), r]));
    return Array.from({ length: weeks }, (_, i) => {
      const date = new Date(start);
      date.setUTCDate(start.getUTCDate() + i * 7);
      const key = date.toISOString().slice(0, 10);
      const record = values.get(key);
      return {
        week: key,
        label: date.toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", timeZone: "UTC" }),
        value: metric === "completed" ? (record?.completed ?? 0) : (record?.[metric] ?? null),
      };
    });
  }, [rows, studentId, metric, weeks]);

  const activity = rows.filter(row => row.memberId === studentId && points.some(point => point.week === row.week));
  const completedSessions = activity.reduce((sum, row) => sum + row.completed, 0);
  const activeSessions = activity.reduce((sum, row) => sum + row.inProgress, 0);
  const hasMeasurements = points.some(p => p.value !== null && (metric === "completed" ? p.value > 0 : true));

  return (
    <section
      className="min-w-0 rounded-2xl border border-border bg-card p-4 sm:p-5"
      aria-label="Seguimiento de alumnos"
    >
      <div className="mb-3 flex items-center gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-primary/20 bg-primary/10 text-primary">
          <BarChart3 aria-hidden="true" className="size-5" />
        </div>
        <div className="min-w-0">
          <h2 className="text-lg font-semibold tracking-tight">Seguimiento de alumnos</h2>
          <p className="text-xs text-muted-foreground">Evolución y actividad de tus atletas.</p>
        </div>
      </div>

      {students.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border p-5 text-center text-sm text-muted-foreground">
          Todavía no tenés alumnos vinculados. Vinculá un alumno para ver su evolución.
        </div>
      ) : (
        <>
          <div className="mb-3 grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="min-w-0 text-xs font-medium text-muted-foreground">
              Alumno
              <select
                value={studentId}
                onChange={e => setStudentId(Number(e.target.value))}
                className={selectClass}
              >
                {students.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>

            <label className="min-w-0 text-xs font-medium text-muted-foreground">
              Indicador
              <select
                value={metric}
                onChange={e => setMetric(e.target.value as Metric)}
                className={selectClass}
              >
                <option value="completed">Sesiones completadas</option>
                <option value="volume">Volumen (kg × repeticiones)</option>
                <option value="maxLoad">Carga máxima (kg)</option>
              </select>
            </label>

            <label className="min-w-0 text-xs font-medium text-muted-foreground sm:col-span-2 lg:col-span-1">
              Período
              <select
                value={weeks}
                onChange={e => setWeeks(Number(e.target.value))}
                className={selectClass}
              >
                <option value={4}>Últimas 4 semanas</option>
                <option value={8}>Últimas 8 semanas</option>
                <option value={12}>Últimas 12 semanas</option>
              </select>
            </label>
          </div>

          <div className="mb-3 flex flex-wrap items-center gap-2 text-xs" aria-live="polite">
            <span className="rounded-lg border border-border bg-background px-3 py-2">
              <strong className="text-foreground">{completedSessions}</strong>{" "}
              {completedSessions === 1 ? "sesión finalizada" : "sesiones finalizadas"}
            </span>
            <span className="rounded-lg border border-border bg-background px-3 py-2">
              <strong className="text-foreground">{activeSessions}</strong>{" "}en curso
            </span>
          </div>

          {hasMeasurements ? (
            <div
              className="h-52 min-w-0 w-full sm:h-60"
              role="img"
              aria-label={`Gráfico de ${metricNames[metric]} por semana`}
            >
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={points} margin={{ top: 12, right: 18, left: 0, bottom: 4 }}>
                  <CartesianGrid stroke="currentColor" strokeOpacity={0.09} vertical={false} />
                  <XAxis
                    dataKey="label"
                    minTickGap={12}
                    tick={{ fill: "#94a3b8", fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={metric !== "completed"}
                    tick={{ fill: "#94a3b8", fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={42}
                  />
                  <Tooltip
                    formatter={(value) => [
                      typeof value === "number" ? formatNumber(value) : "Sin registro",
                      metricNames[metric],
                    ]}
                    labelFormatter={(label) => `Semana del ${label}`}
                    contentStyle={{
                      background: "#071827",
                      border: "1px solid #164e63",
                      borderRadius: 12,
                      color: "#e2e8f0",
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="value"
                    stroke="#06cfc8"
                    strokeWidth={3}
                    dot={{ r: 4, fill: "#06cfc8" }}
                    activeDot={{ r: 6 }}
                    connectNulls={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="flex items-center gap-3 rounded-xl border border-border bg-muted/20 p-4">
              <Activity aria-hidden="true" className="size-5 shrink-0 text-primary" />
              <div className="min-w-0">
                <p className="text-sm font-semibold">Sin datos para este período</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {metric === "completed"
                    ? "No hay sesiones finalizadas en las semanas seleccionadas."
                    : "No hay mediciones de este indicador en las semanas seleccionadas."}
                </p>
              </div>
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
            {hasMeasurements && (
              <p className="text-xs text-muted-foreground">
                {metric === "completed"
                  ? "Semanas sin sesiones completadas se muestran en cero."
                  : "Las semanas sin mediciones se dejan sin valor; no se inventan cargas."}
              </p>
            )}

            <Link
              href={`/trainer/alumnos/${studentId}/progreso`}
              className="ml-auto inline-flex min-h-10 items-center text-sm font-semibold text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
            >
              Ver progreso completo →
            </Link>
          </div>
        </>
      )}
    </section>
  );
}
