"use client";

import { useMemo, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Mail,
  Phone,
  Search,
  Users,
  UserCheck,
  UserX,
  SearchX,
} from "lucide-react";

import { CreateTrainerModal } from "@/components/admin/CreateTrainerModal";
import TrainerProfileModal from "@/components/admin/TrainerProfileModal";
import EditTrainerModal from "@/components/admin/EditTrainerModal";

interface Trainer {
  id: number;
  first_name: string;
  last_name: string;
  email: string;
  phone?: string | null;
  specialization?: string | null;
  bio?: string | null;
  is_active: boolean;
}

interface TrainersDirectoryProps {
  trainers: Trainer[];
}

function normalize(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export default function TrainersDirectory({
  trainers,
}: TrainersDirectoryProps) {
  const [search, setSearch] = useState("");

  const total = trainers.length;
  const active = trainers.filter((trainer) => trainer.is_active).length;
  const inactive = total - active;

  const filteredTrainers = useMemo(() => {
    const query = normalize(search);

    if (!query) return trainers;

    return trainers.filter((trainer) => {
      const searchable = normalize(
        [
          trainer.first_name,
          trainer.last_name,
          trainer.email,
          trainer.specialization,
        ]
          .filter(Boolean)
          .join(" ")
      );

      return searchable.includes(query);
    });
  }, [trainers, search]);

  const stats = [
    {
      label: "Total de entrenadores",
      value: total,
      icon: Users,
      color: "text-primary",
      background: "bg-primary/10",
    },
    {
      label: "Activos",
      value: active,
      icon: UserCheck,
      color: "text-emerald-600 dark:text-emerald-400",
      background: "bg-emerald-500/10",
    },
    {
      label: "Inactivos",
      value: inactive,
      icon: UserX,
      color: "text-muted-foreground",
      background: "bg-muted",
    },
  ];

  return (
    <div className="space-y-6">
      {/* Indicadores */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
        {stats.map((stat, index) => {
          const Icon = stat.icon;

          return (
            <Card
              key={stat.label}
              className={`rounded-2xl ${
                index === 0 ? "col-span-2 sm:col-span-1" : ""
              }`}
            >
              <CardContent className="flex items-center gap-3 p-4 sm:p-5">
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${stat.background}`}
                >
                  <Icon className={`h-5 w-5 ${stat.color}`} />
                </div>

                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground sm:text-sm">
                    {stat.label}
                  </p>

                  <p className="mt-1 text-2xl font-bold tabular-nums">
                    {stat.value}
                  </p>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Buscador */}
      <section className="rounded-2xl border bg-card p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-semibold">
              Equipo de entrenadores
            </h2>

            <p className="mt-1 text-sm text-muted-foreground">
              {filteredTrainers.length} de {total} entrenadores
            </p>
          </div>

          <div className="relative w-full sm:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />

            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar entrenador..."
              aria-label="Buscar entrenador"
              className="h-10 pl-9"
            />
          </div>
        </div>
      </section>

      {/* Directorio */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {filteredTrainers.map((trainer) => (
          <Card
            key={trainer.id}
            className="flex flex-col rounded-2xl transition-colors hover:border-primary/30"
          >
            <CardContent className="flex flex-1 flex-col p-5">
              <div className="flex flex-1 items-start gap-3">
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-primary/10">
                  <span className="text-lg font-bold uppercase text-primary">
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
                      variant="outline"
                      className={
                        trainer.is_active
                          ? "shrink-0 border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                          : "shrink-0 border-border bg-muted text-muted-foreground"
                      }
                    >
                      {trainer.is_active ? "Activo" : "Inactivo"}
                    </Badge>
                  </div>

                  {trainer.specialization && (
                    <p className="mt-1 break-words text-sm font-medium text-primary">
                      {trainer.specialization}
                    </p>
                  )}

                  <div className="mt-3 space-y-2">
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
                    <p className="mt-3 line-clamp-2 break-words text-sm leading-relaxed text-muted-foreground">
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
        ))}

        {/* Sin entrenadores registrados */}
        {total === 0 && (
          <Card className="col-span-full rounded-2xl">
            <CardContent className="flex flex-col items-center gap-3 px-6 py-12 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10">
                <Users className="h-7 w-7 text-primary" />
              </div>

              <h3 className="font-semibold">
                No hay entrenadores registrados
              </h3>

              <p className="text-sm text-muted-foreground">
                Agregá el primer profesional de tu gimnasio.
              </p>

              <CreateTrainerModal buttonText="Agregar primer entrenador" />
            </CardContent>
          </Card>
        )}

        {/* Búsqueda sin resultados */}
        {total > 0 && filteredTrainers.length === 0 && (
          <Card className="col-span-full rounded-2xl">
            <CardContent className="flex flex-col items-center gap-3 px-6 py-12 text-center">
              <SearchX className="h-9 w-9 text-muted-foreground" />

              <h3 className="font-semibold">
                No encontramos entrenadores
              </h3>

              <p className="text-sm text-muted-foreground">
                Probá con otro nombre o especialidad.
              </p>

              <button
                type="button"
                onClick={() => setSearch("")}
                className="text-sm font-medium text-primary hover:underline"
              >
                Limpiar búsqueda
              </button>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}