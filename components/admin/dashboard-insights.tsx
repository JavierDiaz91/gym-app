import { CalendarClock, CircleAlert, Wallet, ChevronRight } from "lucide-react";
import Link from "next/link";
import { AttendanceChart } from "./attendance-chart";
import { RevenueChart } from "./revenue-chart";
import type { getAdminAnalytics } from "@/lib/dashboard/admin-stats";

type Analytics = Awaited<ReturnType<typeof getAdminAnalytics>>;

export function DashboardInsights({
  data,
  modules,
}: {
  data: Analytics;
  modules: string[];
}) {
  const has = (module: string) => modules.includes(module);

  const unavailable = (
    <p className="py-10 text-center text-sm text-muted-foreground">
      Datos no disponibles en este momento.
    </p>
  );

  if (!has("dashboard")) return null;
  const memberTotal = data?.members?.total ?? 0;
  const activePercent = memberTotal ? ((data?.members?.active ?? 0) / memberTotal) * 100 : 0;
  const suspendedPercent = memberTotal ? ((data?.members?.suspended ?? 0) / memberTotal) * 100 : 0;
  const money = (value: number) => new Intl.NumberFormat("es-AR", {style: "currency", currency: "ARS"}).format(value);

  return (
    <div className="grid min-w-0 gap-4 xl:grid-cols-2">
      {has("attendance") && (
        <section className="min-w-0 rounded-2xl border bg-card p-4 sm:p-5">
          <h2 className="font-semibold">
            Evolución de asistencias
          </h2>

          <p className="mb-4 text-xs text-muted-foreground">
            Últimos 7 días · ingresos registrados
          </p>

          {data?.attendance ? (
            <><p className="mb-2 text-2xl font-semibold tabular-nums">{data.attendance.reduce((sum, item) => sum + item.visitas, 0)} <span className="text-xs font-normal text-muted-foreground">asistencias</span></p><AttendanceChart data={data.attendance} /></>
          ) : (
            unavailable
          )}
        </section>
      )}

      {has("payments") && (
        <section className="min-w-0 rounded-2xl border bg-card p-4 sm:p-5">
          <h2 className="font-semibold">
            Evolución de ingresos
          </h2>

          <p className="mb-4 text-xs text-muted-foreground">
            Últimos 6 meses · pagos completados · mes actual parcial
          </p>

          {data?.revenue ? (
            <><p className="mb-2 break-words text-2xl font-semibold tabular-nums">{money(data.revenue.reduce((sum, item) => sum + item.total, 0))}</p><RevenueChart data={data.revenue} /></>
          ) : (
            unavailable
          )}
        </section>
      )}

      {has("memberships") && (
        <section className="min-w-0 rounded-2xl border bg-card p-4 sm:p-5">
          <h2 className="font-semibold">
            Alertas operativas
          </h2>

          <p className="mb-3 text-xs text-muted-foreground">
            Estado de las suscripciones
          </p>

          {data?.alerts ? (
            <div className="divide-y divide-border">
              {[
                {
                  label: "Vencen en los próximos 7 días",
                  value: data.alerts.upcoming,
                  color: "text-warning", icon: CalendarClock,
                },
                {
                  label: "Suscripciones vencidas (histórico)",
                  value: data.alerts.expired,
                  color: "text-destructive", icon: CircleAlert,
                },
                ...(data.alerts.pending === null
                  ? []
                  : [
                      {
                        label: "Suscripciones con pago pendiente",
                        value: data.alerts.pending,
                        color: "text-info", icon: Wallet,
                      },
                    ]),
              ].map((alert) => (
                <Link
                  key={alert.label}
                  href="/admin/membresias"
                  className="flex items-center justify-between gap-3 py-3 text-sm hover:text-primary"
                >
                  <span className="flex min-w-0 flex-1 items-center gap-3"><span className={`flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted ${alert.color}`}><alert.icon className="size-4" /></span>{alert.label}</span>

                  <span
                    className={`font-semibold tabular-nums ${alert.color}`}
                  >
                    {alert.value}
                  </span><ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                </Link>
              ))}
            </div>
          ) : (
            unavailable
          )}
        </section>
      )}

      {has("members") && (
        <section className="min-w-0 rounded-2xl border bg-card p-4 sm:p-5">
          <h2 className="font-semibold">
            Estado de miembros
          </h2>

          <p className="mb-4 text-xs text-muted-foreground">
            Según estado registrado
          </p>

          {data?.members ? (
            <div className="flex flex-wrap items-center justify-center gap-5 sm:justify-start">
              <div className="relative size-32 shrink-0" role="img" aria-label={`${data.members.active} activos, ${data.members.inactive} inactivos, ${data.members.suspended} suspendidos, ${memberTotal} miembros totales`}>
                <svg viewBox="0 0 120 120" className="size-full -rotate-90" aria-hidden="true">
                  <circle cx="60" cy="60" r="49" fill="none" stroke="var(--muted)" strokeWidth="12" />
                  <circle cx="60" cy="60" r="49" fill="none" stroke="var(--primary)" strokeWidth="12" pathLength="100" strokeDasharray={`${activePercent} 100`} />
                  <circle cx="60" cy="60" r="49" fill="none" stroke="var(--warning)" strokeWidth="12" pathLength="100" strokeDasharray={`${suspendedPercent} 100`} strokeDashoffset={-activePercent} />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center"><span className="text-2xl font-semibold">{memberTotal}</span><span className="text-xs text-muted-foreground">Miembros</span></div>
              </div>
              <div className="grid min-w-0 flex-1 gap-2">
              {[
                {
                  label: "Activos",
                  value: data.members.active,
                },
                {
                  label: "Inactivos",
                  value: data.members.inactive,
                },
                {
                  label: "Suspendidos",
                  value: data.members.suspended,
                },
              ].map((member) => (
                <div
                  key={member.label}
                  className="rounded-xl border p-4"
                >
                  <p className="text-xs text-muted-foreground">
                    {member.label}
                  </p>

                  <p className={`mt-2 text-2xl font-semibold tabular-nums ${member.label === "Suspendidos" ? "text-warning" : ""}`}>
                    {member.value}
                  </p>
                </div>
              ))}
              </div>
            </div>
          ) : (
            unavailable
          )}
        </section>
      )}
    </div>
  );
}
