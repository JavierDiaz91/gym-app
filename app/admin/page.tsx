import { getAdminAnalytics } from "@/lib/dashboard/admin-stats";
import { DashboardInsights } from "@/components/admin/dashboard-insights";
import { sql } from "@/lib/db";
import { getDashboardStats, getGymsAction, getSession } from "@/app/actions";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  ArrowUpRight,
  CalendarDays,
  CreditCard,
  Wallet,
  Ban,
  Building2,
  Dumbbell,
  ShieldCheck,
  UserCheck,
  Users,
} from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { KpiSection } from "@/components/admin/kpi-section";

function SuperAdminDashboard({ gyms }: { gyms: any[] }) {
  const safeGyms = Array.isArray(gyms) ? gyms : [];

  const totalGyms = safeGyms.length;
  const activeGyms = safeGyms.filter((gym) => gym?.status === "active").length;
  const suspendedGyms = safeGyms.filter((gym) => gym?.status === "suspended").length;
  const totalMembers = safeGyms.reduce(
    (sum, gym) => sum + Number(gym?.total_members || 0),
    0
  );
  const totalTrainers = safeGyms.reduce(
    (sum, gym) => sum + Number(gym?.total_trainers || 0),
    0
  );

  const recentGyms = safeGyms.slice(0, 5);

  const metrics = [
    {
      label: "Gimnasios",
      value: totalGyms,
      helper: "Tenants registrados",
      icon: Building2,
    },
    {
      label: "Activos",
      value: activeGyms,
      helper: "Operando normalmente",
      icon: ShieldCheck,
    },
    {
      label: "Suspendidos",
      value: suspendedGyms,
      helper: "Requieren revisión",
      icon: Ban,
    },
    {
      label: "Miembros",
      value: totalMembers,
      helper: "En toda la plataforma",
      icon: Users,
    },
    {
      label: "Entrenadores",
      value: totalTrainers,
      helper: "En todos los gimnasios",
      icon: Dumbbell,
    },
  ];

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 border-b border-border pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">
            Kivra SaaS
          </p>
          <h1
            className="mt-2 text-3xl font-bold tracking-tight"
            style={{ fontFamily: "var(--font-heading)" }}
          >
            Dashboard SuperAdmin
          </h1>
          <p className="mt-1 text-muted-foreground">
            Vista global de los gimnasios y usuarios que operan en la plataforma.
          </p>
        </div>

        <Button asChild>
          <Link href="/admin/gimnasios">
            <Building2 className="mr-2 h-4 w-4" />
            Gestionar gimnasios
          </Link>
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {metrics.map(({ label, value, helper, icon: Icon }) => (
          <Card key={label} className="border-border/70 bg-card/70">
            <CardContent className="p-5">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-medium text-muted-foreground">{label}</p>
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-primary/20 bg-primary/10 text-primary">
                  <Icon className="h-4 w-4" />
                </div>
              </div>
              <p className="mt-4 text-3xl font-bold tracking-tight">{value}</p>
              <p className="mt-1 text-xs text-muted-foreground">{helper}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card className="border-border/70 bg-card/70">
        <CardHeader className="flex flex-row items-center justify-between gap-4">
          <div>
            <CardTitle className="text-lg">Gimnasios registrados</CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">
              Resumen operativo de los tenants de Kivra.
            </p>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link href="/admin/gimnasios">Ver todos</Link>
          </Button>
        </CardHeader>

        <CardContent>
          {recentGyms.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
              Todavía no hay gimnasios registrados.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="pb-3 font-medium">Gimnasio</th>
                    <th className="pb-3 font-medium">Miembros</th>
                    <th className="pb-3 font-medium">Entrenadores</th>
                    <th className="pb-3 font-medium">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {recentGyms.map((gym) => (
                    <tr key={gym.id}>
                      <td className="py-4">
                        <p className="font-medium text-foreground">{gym.name}</p>
                        <p className="text-xs text-muted-foreground">{gym.slug}</p>
                      </td>
                      <td className="py-4">{Number(gym.total_members || 0)}</td>
                      <td className="py-4">{Number(gym.total_trainers || 0)}</td>
                      <td className="py-4">
                        <span
                          className={
                            gym.status === "active"
                              ? "inline-flex rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-emerald-500"
                              : "inline-flex rounded-full border border-rose-500/20 bg-rose-500/10 px-2.5 py-1 text-xs font-semibold text-rose-500"
                          }
                        >
                          {gym.status === "active" ? "Activo" : "Suspendido"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default async function AdminDashboardPage() {
  const session = await getSession();

  if (!session) {
    redirect("/login");
  }

  if (session.role === "superadmin") {
    const gymsResult = await getGymsAction();
    const gyms = gymsResult.success ? gymsResult.data : [];

    return <SuperAdminDashboard gyms={gyms} />;
  }

  if (session.role !== "admin" || session.gymId == null) {
    redirect("/login");
  }

  const [gym] = await sql`SELECT name FROM public.gyms WHERE id = ${session.gymId} LIMIT 1`;
  const gymName = String(gym?.name || "Mi gimnasio");
  const today = new Intl.DateTimeFormat("es-AR", { dateStyle: "long", timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());
  const permissions = await sql`SELECT module_code FROM public.saas_module_roles WHERE role = 'admin' AND public.kivra_gym_module_enabled(${session.gymId}::integer, module_code, 'admin')`;
  const enabledModules = permissions.map(row => String(row.module_code));
  const [stats, analytics] = await Promise.all([getDashboardStats(), getAdminAnalytics()]);
  if (analytics?.revenue?.length) stats.monthlyRevenue = analytics.revenue[analytics.revenue.length - 1].total;
  if (analytics?.alerts) stats.activeSubscriptions = analytics.alerts.active;
  const showAttendance = enabledModules.includes("attendance");
  const showMembers = enabledModules.includes("members");
  const showPayments = enabledModules.includes("payments");
  const showMemberships = enabledModules.includes("memberships");

  return (
    <div className="min-w-0 space-y-6 sm:space-y-8">
      <section className="relative isolate overflow-hidden rounded-2xl border border-primary/20 bg-card px-5 py-5 sm:px-7">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-gradient-to-l from-primary/15 to-transparent" />
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Kivra · Gestión inteligente</p>
            <h1 className="mt-2 break-words font-semibold tracking-tight">¡Hola, {gymName}!</h1>
            <p className="mt-1 text-sm text-muted-foreground">Tu gimnasio, bajo control.</p>
          </div>
          <div className="flex w-fit shrink-0 items-center gap-2 rounded-xl border bg-card/80 px-3 py-2 text-xs text-muted-foreground"><CalendarDays className="size-4 text-primary" />{today}</div>
        </div>
      </section>
      <section aria-label="Indicadores operativos" className="space-y-3">
        <h2 className="text-base font-semibold tracking-tight">Resumen operativo</h2>
        <KpiSection stats={stats} enabledModules={enabledModules.filter(code => code !== "payments" || analytics?.revenue != null).filter(code => code !== "memberships" || analytics?.alerts != null)} />
        {!enabledModules.some(code => ["members", "memberships", "attendance", "payments"].includes(code)) && (
          <p className="rounded-xl border border-dashed p-5 text-sm text-muted-foreground">No hay indicadores operativos habilitados.</p>
        )}
      </section>
      <DashboardInsights data={analytics} modules={enabledModules} />
      {(showAttendance || showMembers || showPayments || showMemberships) && (
        <section className="space-y-3">
          <h2 className="text-base font-semibold tracking-tight">Acciones frecuentes</h2>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { enabled: showAttendance, href: "/admin/asistencias", title: "Asistencias", detail: "Control de ingresos", icon: UserCheck },
              { enabled: showMembers, href: "/admin/miembros", title: "Miembros", detail: "Gestionar clientes", icon: Users },
              { enabled: showPayments, href: "/admin/pagos", title: "Pagos y cobros", detail: "Gestionar recaudación", icon: Wallet },
              { enabled: showMemberships, href: "/admin/membresias", title: "Membresías", detail: "Gestionar suscripciones", icon: CreditCard },
            ].filter(item => item.enabled).map(({href,title,detail,icon: Icon}) => (
              <Link key={href} href={href} className="group flex min-w-0 items-center gap-3 rounded-2xl border bg-card p-4 transition-colors hover:border-primary/50 focus-visible:outline-2 focus-visible:outline-ring">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><Icon className="size-5" /></span>
                <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{title}</span><span className="mt-1 block text-xs text-muted-foreground">{detail}</span></span>
                <ArrowUpRight aria-hidden="true" className="size-4 shrink-0 text-primary" />
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
