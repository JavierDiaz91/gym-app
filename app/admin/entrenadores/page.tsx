import { getTrainers } from "@/app/actions";
import { CreateTrainerModal } from "@/components/admin/CreateTrainerModal";
import TrainersDirectory from "./trainers-directory";

export const dynamic = "force-dynamic";

export default async function EntrenadoresPage() {
  const trainers = await getTrainers();

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border bg-card p-5 sm:p-7">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-primary">
              Gestión deportiva
            </p>

            <h1
              className="text-2xl font-bold tracking-tight sm:text-3xl"
              style={{ fontFamily: "var(--font-heading)" }}
            >
              Entrenadores
            </h1>

            <p className="mt-1 text-sm text-muted-foreground sm:text-base">
              Gestioná el equipo de profesionales de tu gimnasio.
            </p>
          </div>

          <CreateTrainerModal buttonText="Nuevo entrenador" />
        </div>
      </section>

      <TrainersDirectory
        trainers={trainers.map((trainer: {
          id: number;
          first_name: string;
          last_name: string;
          email: string;
          phone?: string | null;
          specialization?: string | null;
          bio?: string | null;
          is_active: boolean;
        }) => ({
          id: trainer.id,
          first_name: trainer.first_name,
          last_name: trainer.last_name,
          email: trainer.email,
          phone: trainer.phone ?? null,
          specialization: trainer.specialization ?? null,
          bio: trainer.bio ?? null,
          is_active: trainer.is_active,
        }))}
      />
    </div>
  );
}