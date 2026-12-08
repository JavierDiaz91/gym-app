"use client";

import { useState } from "react";
import Link from "next/link";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

import {
  UserRound,
  Mail,
  Users,
  CalendarDays,
  Dumbbell,
  Loader2,
  ArrowRight,
} from "lucide-react";

import { getTrainerProfile } from "@/app/actions";

interface TrainerProfile {
  id: number;
  first_name: string;
  last_name: string;
  email: string;
  specialization: string;
  bio: string;
  is_active: boolean;
  can_view_members: boolean;
  can_view_classes: boolean;
  total_members: number | null;
  active_classes: number | null;
}

export default function TrainerProfileModal({
  trainerId,
}: {
  trainerId: number;
}) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [trainer, setTrainer] =
    useState<TrainerProfile | null>(null);

  async function handleOpenChange(value: boolean) {
    setOpen(value);

    if (!value) return;

    setLoading(true);
    setError("");
    setTrainer(null);

    try {
      const result = await getTrainerProfile(trainerId);

      if (result.success && result.trainer) {
        setTrainer(result.trainer);
      } else {
        setError(
          result.error || "No se pudo cargar el perfil."
        );
      }
    } catch {
      setError("Ocurrió un error al cargar el perfil.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="flex-1 bg-transparent"
        >
          Ver Perfil
        </Button>
      </DialogTrigger>

      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Perfil del entrenador</DialogTitle>
        </DialogHeader>

        {loading && (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        )}

        {error && (
          <p
            role="alert"
            className="rounded-lg bg-destructive/10 p-4 text-sm text-destructive"
          >
            {error}
          </p>
        )}

        {!loading && trainer && (
          <div className="space-y-6">

            {/* Identificación del entrenador */}

            <div className="flex items-center gap-4">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-primary/10">
                <UserRound className="h-8 w-8 text-primary" />
              </div>

              <div className="min-w-0 space-y-1">
                <h3 className="break-words text-xl font-semibold">
                  {trainer.first_name} {trainer.last_name}
                </h3>

                <Badge
                  variant={
                    trainer.is_active
                      ? "default"
                      : "secondary"
                  }
                >
                  {trainer.is_active ? "Activo" : "Inactivo"}
                </Badge>
              </div>
            </div>

            {/* Información personal y profesional */}

            <div className="space-y-4 rounded-xl border p-4">
              <div className="flex items-start gap-3">
                <Mail className="mt-1 h-4 w-4 shrink-0 text-muted-foreground" />

                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">
                    Correo electrónico
                  </p>

                  <p className="break-all text-sm font-medium">
                    {trainer.email}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <Dumbbell className="mt-1 h-4 w-4 shrink-0 text-muted-foreground" />

                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">
                    Especialidad
                  </p>

                  <p className="break-words text-sm font-medium">
                    {trainer.specialization || "Sin especificar"}
                  </p>
                </div>
              </div>
            </div>

            {/* Indicadores según permisos del gimnasio */}

            {(trainer.can_view_members ||
              trainer.can_view_classes) && (
              <div
                className={`grid gap-3 ${
                  trainer.can_view_members &&
                  trainer.can_view_classes
                    ? "grid-cols-2"
                    : "grid-cols-1"
                }`}
              >

                {/* Alumnos asignados */}

                {trainer.can_view_members &&
                  trainer.total_members !== null && (
                    <Link
                      href={`/admin/entrenadores/${trainer.id}/alumnos`}
                      onClick={() => setOpen(false)}
                      className="group flex min-w-0 flex-col gap-2 rounded-xl border p-4 transition-colors hover:border-primary/50 hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <Users className="h-5 w-5 text-primary" />

                      <p className="text-2xl font-bold">
                        {trainer.total_members}
                      </p>

                      <p className="text-xs text-muted-foreground">
                        Alumnos asignados
                      </p>

                      <div className="mt-auto flex items-center justify-between gap-2 border-t pt-3 text-xs font-medium text-primary">
                        <span>Ver alumnos</span>

                        <ArrowRight className="h-4 w-4 shrink-0 transition-transform group-hover:translate-x-1" />
                      </div>
                    </Link>
                  )}

                {/* Clases activas */}

                {trainer.can_view_classes &&
                  trainer.active_classes !== null && (
                    <Link
                      href={`/admin/entrenadores/${trainer.id}/clases`}
                      onClick={() => setOpen(false)}
                      className="group flex min-w-0 flex-col gap-2 rounded-xl border p-4 transition-colors hover:border-primary/50 hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <CalendarDays className="h-5 w-5 text-primary" />

                      <p className="text-2xl font-bold">
                        {trainer.active_classes}
                      </p>

                      <p className="text-xs text-muted-foreground">
                        Clases activas
                      </p>

                      <div className="mt-auto flex items-center justify-between gap-2 border-t pt-3 text-xs font-medium text-primary">
                        <span>Ver clases</span>

                        <ArrowRight className="h-4 w-4 shrink-0 transition-transform group-hover:translate-x-1" />
                      </div>
                    </Link>
                  )}
              </div>
            )}

            {/* Biografía profesional */}

            <div className="space-y-2">
              <h4 className="text-sm font-semibold">
                Biografía profesional
              </h4>

              <p className="whitespace-pre-wrap break-words rounded-xl border p-4 text-sm text-muted-foreground">
                {trainer.bio || "Sin biografía registrada."}
              </p>
            </div>

            {/* Cerrar modal */}

            <Button
              variant="outline"
              className="w-full"
              onClick={() => setOpen(false)}
            >
              Cerrar
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}