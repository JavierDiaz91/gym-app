import { Users, CreditCard, UserCheck, DollarSign, ArrowUpRight } from "lucide-react";
import Link from "next/link";

interface KpiStats {
  totalMembers: number;
  activeSubscriptions: number;
  todayAttendance: number;
  monthlyRevenue: number;
}

export function KpiSection({ stats, enabledModules }: { stats: KpiStats; enabledModules?: string[] }) {
  const kpis = [
    {
      module: "members",
      title: "Miembros Activos",
      value: stats.totalMembers,
      subtitle: "Clientes registrados activos",
      icon: Users,
      badgeColor: "bg-info/15 text-info",
      glow: "from-info/10",
      hoverBorder: "hover:border-info/40",
    },
    {
      module: "memberships",
      title: "Suscripciones Vigentes",
      value: stats.activeSubscriptions,
      subtitle: "Pases/Planes al día",
      icon: CreditCard,
      badgeColor: "bg-purple/15 text-purple",
      glow: "from-purple/10",
      hoverBorder: "hover:border-purple/40",
    },
    {
      module: "attendance",
      title: "Asistencias Hoy",
      value: stats.todayAttendance,
      subtitle: "Ingresos de la jornada",
      icon: UserCheck,
      badgeColor: "bg-warning/15 text-warning",
      glow: "from-warning/10",
      hoverBorder: "hover:border-warning/40",
    },
    {
      module: "payments",
      title: "Ingresos del Mes",
      value: `$${stats.monthlyRevenue.toLocaleString("es-AR")}`,
      subtitle: "Recaudación acumulada",
      icon: DollarSign,
      badgeColor: "bg-success/15 text-success",
      glow: "from-success/10",
      hoverBorder: "hover:border-success/40",
    },
  ].filter(kpi => !enabledModules || enabledModules.includes(kpi.module));
  if (!kpis.length) return null;
  const columns = ["", "grid-cols-1", "grid-cols-1 sm:grid-cols-2", "grid-cols-1 sm:grid-cols-2 xl:grid-cols-3", "grid-cols-1 min-[420px]:grid-cols-2 xl:grid-cols-4"][kpis.length];

  return (
    <div className={`grid ${columns} gap-3 sm:gap-4`}>
      {kpis.map((kpi) => {
        const Icon = kpi.icon;
        const body = (<>

            <div aria-hidden="true" className={`pointer-events-none absolute inset-0 bg-gradient-to-bl ${kpi.glow} to-transparent`} />

            <div className="relative flex items-start justify-between gap-2">
              <span className="text-xs leading-snug font-medium text-muted-foreground sm:text-sm">
                {kpi.title}
              </span>
              <div className={`shrink-0 p-2.5 rounded-xl ${kpi.badgeColor}`}>
                <Icon className="w-5 h-5" />
              </div>
            </div>

            <div className="relative mt-3">
              <div className="break-words text-2xl sm:text-3xl font-semibold tabular-nums tracking-tight text-foreground">
                {kpi.value}
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                {kpi.subtitle}{kpi.module === "attendance" && <span className="ml-1 inline-flex items-center gap-1 font-medium text-primary">· Ver historial <ArrowUpRight className="size-3" aria-hidden="true"/></span>}
              </p>
            </div>
          </>);
        const cardClass = `relative min-w-0 overflow-hidden rounded-2xl border bg-card p-4 sm:p-4 text-card-foreground shadow-sm transition-colors duration-200 ${kpi.hoverBorder}`;
        return kpi.module === "attendance" ? (
          <Link key={kpi.module} href="/admin/asistencias#historial" className={cardClass + " block focus-visible:outline-2 focus-visible:outline-primary"} aria-label="Ver historial de asistencias de hoy">{body}</Link>
        ) : <div key={kpi.module} className={cardClass}>{body}</div>;
      })}
    </div>
  );
}
