import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { getTrainers } from "@/app/actions";
import { Mail, Phone } from "lucide-react";
import { CreateTrainerModal } from "@/components/admin/CreateTrainerModal";
import TrainerProfileModal from "@/components/admin/TrainerProfileModal";
import EditTrainerModal from "@/components/admin/EditTrainerModal";

export const dynamic = "force-dynamic";

export default async function EntrenadoresPage() {
  const trainers = await getTrainers();

  return (
    <div className="space-y-8">
      <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1
            className="text-3xl font-bold"
            style={{ fontFamily: "var(--font-heading)" }}
          >
            Entrenadores
          </h1>

          <p className="text-muted-foreground">
            Gestiona el equipo de entrenadores
          </p>
        </div>

        <CreateTrainerModal buttonText="Nuevo Entrenador" />
      </div>

      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3">
        {trainers.length > 0 ? (
          trainers.map((trainer: {
            id: number;
            first_name: string;
            last_name: string;
            email: string;
            phone?: string;
            specialization?: string;
            bio?: string;
            is_active: boolean;
          }) => (
            <Card key={trainer.id} className="flex flex-col">
              <CardContent className="flex flex-1 flex-col pt-6">
                <div className="flex flex-1 items-start gap-4">
                  <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-primary/10">
                    <span className="text-xl font-bold text-primary">
                      {trainer.first_name?.[0] || ""}
                      {trainer.last_name?.[0] || ""}
                    </span>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="break-words font-semibold">
                        {trainer.first_name} {trainer.last_name}
                      </h3>

                      <Badge
                        variant={
                          trainer.is_active
                            ? "default"
                            : "secondary"
                        }
                        className="shrink-0"
                      >
                        {trainer.is_active ? "Activo" : "Inactivo"}
                      </Badge>
                    </div>

                    {trainer.specialization && (
                      <p className="mt-1 break-words text-sm font-medium text-primary">
                        {trainer.specialization}
                      </p>
                    )}

                    <div className="mt-3 space-y-1">
                      <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        <Mail className="h-4 w-4 shrink-0" />

                        <span
                          className="truncate"
                          title={trainer.email}
                        >
                          {trainer.email}
                        </span>
                      </div>

                      {trainer.phone && (
                        <div className="flex items-center gap-2 text-sm text-muted-foreground">
                          <Phone className="h-4 w-4 shrink-0" />

                          <span className="break-all">
                            {trainer.phone}
                          </span>
                        </div>
                      )}
                    </div>

                    {trainer.bio && (
                      <p className="mt-3 line-clamp-2 break-words text-sm text-muted-foreground">
                        {trainer.bio}
                      </p>
                    )}
                  </div>
                </div>

                <div className="mt-5 flex gap-2 border-t pt-4">
                  <TrainerProfileModal trainerId={trainer.id} />

                  <EditTrainerModal trainerId={trainer.id} />
                </div>
              </CardContent>
            </Card>
          ))
        ) : (
          <Card className="col-span-full">
            <CardContent className="py-12 text-center">
              <p className="mb-4 text-muted-foreground">
                No hay entrenadores registrados
              </p>

              <CreateTrainerModal buttonText="Agregar Primer Entrenador" />
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}