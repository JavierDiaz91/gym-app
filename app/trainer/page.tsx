import Link from "next/link";
import { sql } from "@/lib/db";
import StudentProgressChart, {
  type StudentOption,
  type StudentProgressRow,
} from "@/components/trainer/StudentProgressChart";
import {
  ArrowRight,
  CalendarDays,
  ClipboardList,
  Dumbbell,
  PlusCircle,
  TrendingUp,
  UserPlus,
  Users,
} from "lucide-react";
import { getTrainerStats, getSession } from "@/app/actions";

export const revalidate = 0;

export default async function TrainerDashboardPage() {
  const session = await getSession();
  if (!session || session.role !== "trainer") {
    return null;
  }

  const permissions = session.gymId == null ? [] : await sql`SELECT module_code FROM public.saas_module_roles WHERE role = 'trainer' AND public.kivra_gym_module_enabled(${session.gymId}::integer, module_code, 'trainer')`;
  const enabled = new Set(permissions.map(row => String(row.module_code)));
  const showMembers = enabled.has("members");
  const showTraining = enabled.has("training");
  const { totalAlumnos, totalRutinas, assignmentRate } = await getTrainerStats(session.id);
  // Restrict every student and training record to this trainer and tenant.
  const linkedStudents = !showMembers || session.gymId == null ? [] : await sql`
    SELECT DISTINCT m.id, m.first_name, m.last_name
    FROM trainers t
    JOIN trainer_members tm ON tm.trainer_id = t.id
    JOIN members m ON m.id = tm.member_id AND m.gym_id = t.gym_id
    WHERE t.user_id = ${session.id} AND t.gym_id = ${session.gymId}
    ORDER BY m.first_name, m.last_name, m.id
  `;
  const students: StudentOption[] = linkedStudents.map(row => ({
    id: Number(row.id),
    name: `${String(row.first_name)} ${String(row.last_name || "")}`.trim(),
  }));
  const studentIds = students.map(student => student.id);
  const progressRows = showTraining && studentIds.length && session.gymId != null ? await sql`
    SELECT ws.member_id,
           to_char(date_trunc('week', ws.started_at AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS week,
           COUNT(DISTINCT ws.id) FILTER (WHERE ws.status = 'completed')::int AS completed,
           COUNT(DISTINCT ws.id) FILTER (WHERE ws.status = 'in_progress')::int AS in_progress,
           SUM(GREATEST(wsl.actual_load, 0) * GREATEST(wsl.actual_reps, 0))
             FILTER (WHERE wsl.actual_load IS NOT NULL AND wsl.actual_reps IS NOT NULL) AS volume,
           MAX(wsl.actual_load) FILTER (WHERE wsl.actual_load >= 0) AS max_load
    FROM workout_sessions ws
    JOIN member_training_plans mtp
      ON mtp.id = ws.member_training_plan_id
      AND mtp.member_id = ws.member_id
      AND mtp.gym_id = ${session.gymId}
    JOIN trainers t ON t.id = mtp.trainer_id
      AND t.user_id = ${session.id} AND t.gym_id = ${session.gymId}
    LEFT JOIN workout_set_logs wsl ON wsl.workout_session_id = ws.id
    WHERE ws.member_id = ANY(${studentIds}::bigint[])
      AND ws.started_at >= NOW() - INTERVAL '13 weeks'
    GROUP BY ws.member_id, date_trunc('week', ws.started_at AT TIME ZONE 'UTC')
    ORDER BY week
  ` : [];
  const progress: StudentProgressRow[] = progressRows.map(row => ({
    memberId: Number(row.member_id),
    week: String(row.week),
    completed: Number(row.completed || 0),
    inProgress: Number(row.in_progress || 0),
    volume: row.volume == null ? null : Number(row.volume),
    maxLoad: row.max_load == null ? null : Number(row.max_load),
  }));

  const stats = [
    {
      visible: showMembers,
      title: "Alumnos vinculados",
      value: totalAlumnos.toString(),
      description: "En tu equipo de entrenamiento",
      icon: Users,
    },
    {
      visible: showTraining,
      title: "Planificaciones",
      value: totalRutinas.toString(),
      description: "Planes creados por vos",
      icon: ClipboardList,
    },
    {
      visible: showMembers && showTraining,
      title: "Con plan asignado",
      value: `${assignmentRate}%`,
      description: "Alumnos con asignación en estado activo",
      icon: TrendingUp,
    },
  ].filter((stat) => stat.visible);

  const actions = [
    {
      visible: showTraining,
      title: "Crear planificación",
      description: "Creá un plan nuevo o reutilizá uno existente.",
      href: "/trainer/rutinas/planes",
      icon: PlusCircle,
      primary: true,
    },
    {
      visible: showMembers && showTraining,
      title: "Asignar rutina",
      description: "Elegí un alumno y asignale su plan.",
      href: "/trainer/alumnos",
      icon: ClipboardList,
      primary: false,
    },
    {
      visible: showMembers,
      title: "Mis alumnos",
      description: "Consultá y gestioná tus alumnos vinculados.",
      href: "/trainer/alumnos",
      icon: Users,
      primary: false,
    },
    {
      visible: showTraining,
      title: "Biblioteca de ejercicios",
      description: "Consultá y organizá tus ejercicios.",
      href: "/trainer/ejercicios",
      icon: Dumbbell,
      primary: false,
    },
    {
      visible: showMembers && showTraining,
      title: "Asignación grupal",
      description: "Gestioná asignaciones para varios alumnos.",
      href: "/trainer/asignar-masivo",
      icon: UserPlus,
      primary: false,
    },
    {
      visible: enabled.has("classes"),
      title: "Mis clases",
      description: "Consultá tus actividades grupales.",
      href: "/trainer/clases",
      icon: CalendarDays,
      primary: false,
    },
  ].filter((action) => action.visible);

  return (
    <div className="mx-auto w-full min-w-0 space-y-5 pb-4 text-foreground sm:space-y-6">
      {/* Presentación */}
      <header className="relative isolate overflow-hidden rounded-2xl border border-primary/20 bg-card p-3.5 sm:p-4 lg:p-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-16 -top-24 -z-10 size-72 rounded-full bg-primary/10 blur-[90px]"
        />

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="mb-1 text-sm font-medium text-primary">
              Panel del entrenador
            </p>
            <h1 className="text-2xl font-semibold leading-tight tracking-tight sm:text-3xl">
              ¡Hola, Profe!
            </h1>
            <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-muted-foreground sm:text-base">
              {showTraining
                ? "Organizá tus entrenamientos y acompañá el progreso de tus alumnos."
                : "Consultá las herramientas habilitadas para tu cuenta."}
            </p>
          </div>

          {showMembers && (
            <Link
              href="/trainer/alumnos"
              className="inline-flex min-h-12 w-full shrink-0 items-center justify-center gap-2 rounded-xl border border-border bg-background/60 px-4 py-3 text-sm font-semibold transition-colors hover:border-primary/40 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:w-auto"
            >
              <UserPlus aria-hidden="true" className="size-4 shrink-0" />
              Vincular alumno
            </Link>
          )}
        </div>
      </header>

      {/* Acciones frecuentes */}
      {actions.length > 0 && (
        <section aria-labelledby="trainer-actions-title" className="min-w-0">
          <h2 id="trainer-actions-title" className="mb-3 text-lg font-semibold tracking-tight sm:text-xl">
            ¿Qué querés hacer hoy?
          </h2>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {actions.map(({ title, description, href, icon: Icon, primary }) => (
              <Link
                key={title}
                href={href}
                className={`group flex min-h-[88px] min-w-0 items-center gap-3 rounded-2xl border p-4 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:min-h-[96px] sm:gap-3 sm:p-4 ${
                  primary
                    ? "border-primary/40 bg-primary/10 hover:border-primary hover:bg-primary/15"
                    : "border-border bg-card hover:border-primary/40 hover:bg-accent/50"
                }`}
              >
                <div
                  className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${
                    primary
                      ? "bg-primary text-primary-foreground"
                      : "border border-primary/15 bg-primary/10 text-primary"
                  }`}
                >
                  <Icon aria-hidden="true" className="size-5" strokeWidth={1.8} />
                </div>

                <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-semibold leading-snug tracking-tight sm:text-base">
                    {title}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                    {description}
                  </p>
                </div>

                <ArrowRight
                  aria-hidden="true"
                  className="size-4 shrink-0 text-primary transition-transform motion-safe:group-hover:translate-x-0.5"
                />
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Indicadores existentes */}
      {stats.length > 0 && (
        <section aria-labelledby="trainer-stats-title" className="min-w-0">
          <h2 id="trainer-stats-title" className="mb-3 text-lg font-semibold tracking-tight sm:text-xl">
            Tu equipo en números
          </h2>

          <div className={`grid grid-cols-1 gap-3 ${
            stats.length === 3
              ? "sm:grid-cols-3"
              : stats.length === 2
                ? "sm:grid-cols-2"
                : ""
          }`}>
            {stats.map(({ title, value, description, icon: Icon }) => (
              <article
                key={title}
                className="min-w-0 rounded-2xl border border-border bg-card p-3.5 sm:p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-sm font-medium leading-snug text-muted-foreground">
                      {title}
                    </h3>
                    <p className="mt-1 text-3xl font-semibold tracking-tight tabular-nums">
                      {value}
                    </p>
                  </div>
                  <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <Icon aria-hidden="true" className="size-5" strokeWidth={1.8} />
                  </div>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                  {description}
                </p>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* Seguimiento deportivo existente */}
      {showMembers && showTraining && (
        <section aria-label="Seguimiento deportivo" className="min-w-0">
          <StudentProgressChart students={students} rows={progress} />
        </section>
      )}

      {actions.length === 0 && (
        <div className="rounded-2xl border border-border bg-card p-6 text-sm text-muted-foreground">
          No hay funcionalidades deportivas habilitadas para este panel.
        </div>
      )}
    </div>
  );
}
