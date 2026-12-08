import Link from "next/link";
import { notFound } from "next/navigation";
import { getTrainerClassesFromAdmin } from "@/app/actions";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  ArrowLeft,
  CalendarDays,
  Clock,
  Users,
  Dumbbell,
  UserRound,
  MapPin,
} from "lucide-react";

export const dynamic = "force-dynamic";

const DAYS = [
  "Domingo",
  "Lunes",
  "Martes",
  "Miércoles",
  "Jueves",
  "Viernes",
  "Sábado",
];

export default async function TrainerClasesPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const trainerId = Number(id);

  if (!Number.isSafeInteger(trainerId) || trainerId <= 0) {
    notFound();
  }

  const result = await getTrainerClassesFromAdmin(trainerId);

  if (!result) {
    notFound();
  }

  const { trainer, classes } = result;

  const activeClasses = classes.filter(
    (item) => item.is_active
  ).length;

  return (
    <div className="space-y-6">
      <Button variant="ghost" asChild>
        <Link href="/admin/entrenadores">
          <ArrowLeft className="mr-2 h-4 w-4" />
          Volver a entrenadores
        </Link>
      </Button>

      <Card>
        <CardContent className="flex flex-col gap-5 pt-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-primary/10">
              <UserRound className="h-8 w-8 text-primary" />
            </div>

            <div className="space-y-2">
              <h1 className="text-2xl font-bold">
                {trainer.first_name} {trainer.last_name}
              </h1>

              <div className="flex flex-wrap items-center gap-2">
                <Badge
                  variant={
                    trainer.is_active ? "default" : "secondary"
                  }
                >
                  {trainer.is_active ? "Activo" : "Inactivo"}
                </Badge>

                <span className="text-sm text-muted-foreground">
                  Entrenador
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-xl border p-4">
            <CalendarDays className="h-6 w-6 text-primary" />

            <div>
              <p className="text-2xl font-bold">
                {activeClasses}
              </p>
              <p className="text-xs text-muted-foreground">
                Clases activas
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      <div>
        <h2 className="text-xl font-semibold">
          Clases asignadas
        </h2>

        <p className="mt-1 text-sm text-muted-foreground">
          Actividades deportivas a cargo de este entrenador.
        </p>
      </div>

      {classes.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
            <CalendarDays className="h-10 w-10 text-muted-foreground" />

            <p className="font-medium">
              No hay clases asignadas
            </p>

            <p className="text-sm text-muted-foreground">
              Este entrenador todavía no tiene clases vinculadas.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {classes.map((item) => (
            <Card key={item.id}>
              <CardContent className="space-y-5 pt-6">
                <div className="flex items-start gap-3">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary/10">
                    <Dumbbell className="h-6 w-6 text-primary" />
                  </div>

                  <div className="min-w-0 flex-1">
                    <h3 className="break-words text-lg font-semibold">
                      {item.name}
                    </h3>

                    <p className="text-sm text-muted-foreground">
                      {item.category || "Sin categoría"}
                    </p>
                  </div>

                  <Badge
                    variant={
                      item.is_active ? "default" : "secondary"
                    }
                  >
                    {item.is_active ? "Activa" : "Inactiva"}
                  </Badge>
                </div>

                {item.description && (
                  <p className="text-sm text-muted-foreground">
                    {item.description}
                  </p>
                )}

                <div className="grid grid-cols-2 gap-3 border-y py-4">
                  <div className="flex items-center gap-3">
                    <Users className="h-5 w-5 shrink-0 text-primary" />

                    <div>
                      <p className="font-semibold">
                        {item.capacity} personas
                      </p>

                      <p className="text-xs text-muted-foreground">
                        Capacidad máxima
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <Clock className="h-5 w-5 shrink-0 text-primary" />

                    <div>
                      <p className="font-semibold">
                        {item.duration_minutes} min
                      </p>

                      <p className="text-xs text-muted-foreground">
                        Duración
                      </p>
                    </div>
                  </div>
                </div>

                <div className="space-y-3">
                  <h4 className="text-sm font-semibold">
                    Horarios semanales
                  </h4>

                  {item.schedules.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      Sin horarios configurados.
                    </p>
                  ) : (
                    item.schedules.map((schedule) => (
                      <div
                        key={schedule.id}
                        className="flex flex-wrap items-center gap-3 rounded-lg border bg-muted/20 p-3"
                      >
                        <CalendarDays className="h-5 w-5 shrink-0 text-primary" />

                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium">
                            {DAYS[schedule.day_of_week] ??
                              "Día sin definir"}
                          </p>

                          <p className="text-sm text-muted-foreground">
                            {schedule.start_time.slice(0, 5)}
                            {" - "}
                            {schedule.end_time.slice(0, 5)}
                          </p>

                          {schedule.room && (
                            <div className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                              <MapPin className="h-3 w-3" />
                              Sala: {schedule.room}
                            </div>
                          )}
                        </div>

                        {!schedule.is_active && (
                          <Badge variant="secondary">
                            Inactivo
                          </Badge>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}