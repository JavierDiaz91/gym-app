import Link from "next/link";
import { notFound } from "next/navigation";
import { getTrainerMembersFromAdmin } from "@/app/actions";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  ArrowLeft,
  ArrowRight,
  Users,
  Mail,
  Phone,
  UserRound,
} from "lucide-react";

export const dynamic = "force-dynamic";

export default async function TrainerAlumnosPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const trainerId = Number(id);

  if (!Number.isSafeInteger(trainerId) || trainerId <= 0) {
    notFound();
  }

  const result = await getTrainerMembersFromAdmin(trainerId);

  if (!result) {
    notFound();
  }

  const { trainer, members } = result;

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
            <Users className="h-6 w-6 text-primary" />

            <div>
              <p className="text-2xl font-bold">
                {members.length}
              </p>

              <p className="text-xs text-muted-foreground">
                Alumnos asignados
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      <div>
        <h2 className="text-xl font-semibold">
          Alumnos asignados
        </h2>

        <p className="mt-1 text-sm text-muted-foreground">
          Miembros del gimnasio vinculados a este entrenador.
        </p>
      </div>

      {members.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
            <Users className="h-10 w-10 text-muted-foreground" />

            <p className="font-medium">
              No hay alumnos asignados
            </p>

            <p className="text-sm text-muted-foreground">
              Este entrenador todavía no tiene miembros vinculados.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {members.map((member) => (
            <Card key={member.id}>
              <CardContent className="space-y-4 pt-6">
                <div className="flex items-start gap-3">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary/10 font-semibold text-primary">
                    {member.first_name[0] || ""}
                    {member.last_name[0] || ""}
                  </div>

                  <div className="min-w-0 flex-1 space-y-1">
                    <h3 className="break-words font-semibold">
                      {member.first_name} {member.last_name}
                    </h3>

                    <p className="text-xs text-muted-foreground">
                      Miembro #{member.id}
                    </p>

                    {member.email && (
                      <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        <Mail className="h-4 w-4 shrink-0" />
                        <span className="break-all">
                          {member.email}
                        </span>
                      </div>
                    )}

                    {member.phone && (
                      <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        <Phone className="h-4 w-4 shrink-0" />
                        {member.phone}
                      </div>
                    )}
                  </div>
                </div>

                <div className="border-t pt-4">
                  <Button
                    variant="outline"
                    className="w-full"
                    asChild
                  >
                    <Link href={`/admin/miembros/${member.id}`}>
                      Ver ficha del miembro
                      <ArrowRight className="ml-2 h-4 w-4" />
                    </Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}