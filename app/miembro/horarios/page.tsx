
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Clock,
  MapPin,
  Phone,
  Mail,
  CalendarX,
  Building2,
} from "lucide-react";
import { getSession } from "@/app/actions";
import { redirect } from "next/navigation";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const dayGroups = [
  { key: "lun_vie", label: "Lunes a viernes" },
  { key: "sabado", label: "Sábados" },
  { key: "domingo", label: "Domingos" },
] as const;

function formatDate(value: string) {
  return new Date(`${value}T12:00:00Z`).toLocaleDateString(
    "es-AR",
    {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "America/Argentina/Buenos_Aires",
    }
  );
}

export default async function HorariosPage() {
  const session = await getSession();

  if (
    !session ||
    session.role !== "member" ||
    session.gymId == null
  ) {
    redirect("/login");
  }

  const gymId = Number(session.gymId);

  if (!Number.isSafeInteger(gymId) || gymId <= 0) {
    redirect("/login");
  }

  const [gym] = await sql`
    SELECT
      g.id,
      g.name,
      g.address,
      g.phone,
      g.email,
      g.status
    FROM public.gyms g
    WHERE g.id = ${gymId}
      AND EXISTS (
        SELECT 1
        FROM public.members m
        WHERE m.gym_id = g.id
          AND m.user_id = ${session.id}
      )
    LIMIT 1
  `;

  if (!gym) {
    redirect("/login");
  }

  if (gym.status !== "active") {
    redirect("/cuenta-suspendida");
  }

  const [schedules, holidays, clockRows] =
    await sql.transaction(
      [
        sql`
          SELECT
            day_group,
            TO_CHAR(open_time, 'HH24:MI') AS open_time,
            TO_CHAR(close_time, 'HH24:MI') AS close_time,
            is_closed
          FROM public.gym_schedules
          WHERE gym_id = ${gymId}
        `,
        sql`
          SELECT
            id,
            TO_CHAR(holiday_date, 'YYYY-MM-DD') AS fecha,
            description
          FROM public.gym_holidays
          WHERE gym_id = ${gymId}
            AND holiday_date >= public.kivra_today()
          ORDER BY holiday_date ASC
        `,
        sql`
          SELECT
            TO_CHAR(public.kivra_today(), 'YYYY-MM-DD') AS today,
            EXTRACT(
              ISODOW FROM NOW() AT TIME ZONE
              'America/Argentina/Buenos_Aires'
            )::integer AS weekday,
            TO_CHAR(
              NOW() AT TIME ZONE
              'America/Argentina/Buenos_Aires',
              'HH24:MI'
            ) AS current_time
        `,
      ],
      { isolationLevel: "RepeatableRead" }
    );

  const clock = clockRows[0];
  const weekday = Number(clock.weekday);

  const todayGroup =
    weekday === 6
      ? "sabado"
      : weekday === 7
        ? "domingo"
        : "lun_vie";

  const todaySchedule = schedules.find(
    (s) => s.day_group === todayGroup
  );

  const todayHoliday = holidays.find(
    (h) => h.fecha === clock.today
  );

  const hasValidSchedule =
    todaySchedule?.is_closed === false &&
    typeof todaySchedule.open_time === "string" &&
    typeof todaySchedule.close_time === "string" &&
    todaySchedule.open_time < todaySchedule.close_time;

  const isOpen =
    !todayHoliday &&
    hasValidSchedule &&
    clock.current_time >= todaySchedule!.open_time &&
    clock.current_time < todaySchedule!.close_time;

  const statusKnown =
    Boolean(todayHoliday) ||
    todaySchedule?.is_closed === true ||
    hasValidSchedule;

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">
            Mi gimnasio
          </h1>
          <p className="text-muted-foreground mt-1">
            Horarios de atención, cierres y contacto.
          </p>
        </div>

        <span
          className={`inline-flex items-center gap-2 rounded-full
            border px-3 py-1.5 text-sm font-medium ${
              !statusKnown
                ? "bg-muted text-muted-foreground"
                : isOpen
                  ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/30"
                  : "bg-red-500/10 text-red-500 border-red-500/30"
            }`}
        >
          <span className="size-2 rounded-full bg-current" />
          {!statusKnown
            ? "Horario no informado"
            : isOpen
              ? "Abierto ahora"
              : "Cerrado ahora"}
        </span>
      </div>

      <Card>
        <CardContent className="flex items-center gap-4 p-5">
          <div className="rounded-xl bg-primary/10 p-3 text-primary">
            <Building2 className="size-6" />
          </div>
          <div className="min-w-0">
            <h2 className="font-bold text-xl break-words">
              {gym.name}
            </h2>
            <p className="text-sm text-muted-foreground">
              Información de tu gimnasio
            </p>
          </div>
        </CardContent>
      </Card>

      {todayHoliday && (
        <div
          role="status"
          className="flex items-start gap-3 rounded-xl border
            border-amber-500/30 bg-amber-500/10 p-4"
        >
          <CalendarX className="size-5 shrink-0 text-amber-500" />
          <div>
            <p className="font-semibold">
              Hoy el gimnasio permanece cerrado
            </p>
            <p className="text-sm text-muted-foreground">
              {todayHoliday.description}
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Clock className="size-5 text-primary" />
              Horarios de atención
            </CardTitle>
            <CardDescription>
              Horarios semanales del gimnasio.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-3">
            {dayGroups.map((group) => {
              const schedule = schedules.find(
                (s) => s.day_group === group.key
              );

              const isToday = group.key === todayGroup;

              const validHours =
                schedule?.is_closed === false &&
                typeof schedule.open_time === "string" &&
                typeof schedule.close_time === "string" &&
                schedule.open_time < schedule.close_time;

              return (
                <div
                  key={group.key}
                  className={`flex flex-wrap items-center
                    justify-between gap-2 rounded-xl p-4 ${
                      isToday
                        ? "bg-primary/5 border border-primary/30"
                        : "bg-muted/40"
                    }`}
                >
                  <div className="flex items-center gap-2">
                    <span className="font-medium">
                      {group.label}
                    </span>
                    {isToday && (
                      <span className="rounded-full bg-primary/10
                        px-2 py-0.5 text-xs text-primary">
                        Hoy
                      </span>
                    )}
                  </div>

                  <span
                    className={`text-sm font-medium ${
                      schedule?.is_closed === true
                        ? "text-red-500"
                        : "text-muted-foreground"
                    }`}
                  >
                    {schedule?.is_closed === true
                      ? "Cerrado"
                      : validHours
                        ? `${schedule!.open_time} – ${schedule!.close_time}`
                        : "No informado"}
                  </span>
                </div>
              );
            })}

            <p className="text-xs text-muted-foreground">
              Horarios expresados en hora argentina.
              Estado calculado al cargar la página.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CalendarX className="size-5 text-amber-500" />
              Próximos cierres especiales
            </CardTitle>
            <CardDescription>
              Feriados y días sin atención.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-3">
            {holidays.length === 0 ? (
              <div className="rounded-xl border border-dashed
                p-6 text-center text-sm text-muted-foreground">
                No hay cierres especiales programados.
              </div>
            ) : (
              holidays.map((holiday) => (
                <div
                  key={String(holiday.id)}
                  className="rounded-xl border border-amber-500/20
                    bg-amber-500/5 p-4 space-y-1"
                >
                  <p className="text-xs font-medium text-amber-500">
                    {formatDate(String(holiday.fecha))}
                  </p>

                  <p className="font-semibold break-words">
                    {holiday.description}
                  </p>

                  <p className="text-xs text-muted-foreground">
                    Gimnasio cerrado
                  </p>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Información de contacto</CardTitle>
          <CardDescription>
            Datos proporcionados por la administración.
          </CardDescription>
        </CardHeader>

        <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="flex items-start gap-3">
            <div className="rounded-lg bg-primary/10 p-3 text-primary">
              <MapPin className="size-5" />
            </div>
            <div className="min-w-0">
              <p className="font-medium">Dirección</p>
              <p className="text-sm text-muted-foreground break-words">
                {gym.address || "No informada"}
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <div className="rounded-lg bg-primary/10 p-3 text-primary">
              <Phone className="size-5" />
            </div>
            <div className="min-w-0">
              <p className="font-medium">Teléfono</p>
              <p className="text-sm text-muted-foreground break-words">
                {gym.phone || "No informado"}
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <div className="rounded-lg bg-primary/10 p-3 text-primary">
              <Mail className="size-5" />
            </div>
            <div className="min-w-0">
              <p className="font-medium">Correo electrónico</p>
              <p className="text-sm text-muted-foreground break-all">
                {gym.email || "No informado"}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
