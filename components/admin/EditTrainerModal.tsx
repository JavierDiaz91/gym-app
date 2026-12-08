"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Loader2, AlertTriangle } from "lucide-react";
import {
  getTrainerProfile,
  updateTrainer,
} from "@/app/actions";

interface TrainerForm {
  first_name: string;
  last_name: string;
  email: string;
  specialization: string;
  bio: string;
  is_active: boolean;
}

export default function EditTrainerModal({
  trainerId,
}: {
  trainerId: number;
}) {
  const router = useRouter();

  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState<TrainerForm | null>(null);
  const [original, setOriginal] = useState<TrainerForm | null>(null);

  async function handleOpenChange(value: boolean) {
    if (saving || loading) return;

    setOpen(value);

    if (!value) return;

    setLoading(true);
    setError("");
    setForm(null);
    setOriginal(null);

    try {
      const result = await getTrainerProfile(trainerId);

      if (result.success && result.trainer) {
        const data: TrainerForm = {
          first_name: result.trainer.first_name,
          last_name: result.trainer.last_name,
          email: result.trainer.email,
          specialization: result.trainer.specialization ?? "",
          bio: result.trainer.bio ?? "",
          is_active: result.trainer.is_active,
        };

        setForm(data);
        setOriginal(data);
      } else {
        setError(
          result.error || "No se pudo cargar el entrenador."
        );
      }
    } catch {
      setError("Ocurrió un error al cargar los datos.");
    } finally {
      setLoading(false);
    }
  }

  function updateField<K extends keyof TrainerForm>(
    field: K,
    value: TrainerForm[K]
  ) {
    setForm((current) =>
      current ? { ...current, [field]: value } : current
    );
  }

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (!form || saving) return;

    setSaving(true);
    setError("");

    try {
      const formData = new FormData();

      formData.set("first_name", form.first_name);
      formData.set("last_name", form.last_name);
      formData.set("email", form.email);
      formData.set("specialization", form.specialization);
      formData.set("bio", form.bio);
      formData.set("is_active", String(form.is_active));

      const result = await updateTrainer(
        trainerId,
        formData
      );

      if (!result.success) {
        setError(
          result.error || "No se pudieron guardar los cambios."
        );
        return;
      }

      setOpen(false);
      router.refresh();
    } catch {
      setError("Ocurrió un error al guardar los cambios.");
    } finally {
      setSaving(false);
    }
  }

  const deactivating =
    original?.is_active === true &&
    form?.is_active === false;

  const emailChanged =
    original &&
    form &&
    original.email !== form.email.trim().toLowerCase();

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="flex-1 bg-transparent"
        >
          Editar
        </Button>
      </DialogTrigger>

      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Editar entrenador</DialogTitle>

          <DialogDescription>
            Actualizá los datos personales, profesionales
            y el estado de acceso del entrenador.
          </DialogDescription>
        </DialogHeader>

        {loading && (
          <div className="flex justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive"
          >
            {error}
          </div>
        )}

        {!loading && form && (
          <form
            onSubmit={handleSubmit}
            className="space-y-5"
          >
            <fieldset
              disabled={saving}
              className="space-y-5"
            >
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="edit-first-name">
                    Nombre
                  </Label>

                  <Input
                    id="edit-first-name"
                    value={form.first_name}
                    onChange={(e) =>
                      updateField("first_name", e.target.value)
                    }
                    maxLength={100}
                    required
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="edit-last-name">
                    Apellido
                  </Label>

                  <Input
                    id="edit-last-name"
                    value={form.last_name}
                    onChange={(e) =>
                      updateField("last_name", e.target.value)
                    }
                    maxLength={100}
                    required
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="edit-email">
                  Correo electrónico
                </Label>

                <Input
                  id="edit-email"
                  type="email"
                  value={form.email}
                  onChange={(e) =>
                    updateField("email", e.target.value)
                  }
                  maxLength={254}
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="edit-specialization">
                  Especialidad
                </Label>

                <Input
                  id="edit-specialization"
                  value={form.specialization}
                  onChange={(e) =>
                    updateField("specialization", e.target.value)
                  }
                  maxLength={255}
                  placeholder="Ej. Entrenamiento funcional"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="edit-bio">
                  Biografía profesional
                </Label>

                <Textarea
                  id="edit-bio"
                  value={form.bio}
                  onChange={(e) =>
                    updateField("bio", e.target.value)
                  }
                  maxLength={5000}
                  rows={4}
                  placeholder="Experiencia y formación profesional..."
                />
              </div>

              <div className="space-y-3 rounded-xl border p-4">
                <div>
                  <Label htmlFor="edit-status">
                    Estado del entrenador
                  </Label>

                  <p className="mt-1 text-xs text-muted-foreground">
                    Controlá el acceso del entrenador a Kivra.
                  </p>
                </div>

                <select
                  id="edit-status"
                  value={String(form.is_active)}
                  onChange={(e) =>
                    updateField(
                      "is_active",
                      e.target.value === "true"
                    )
                  }
                  className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                >
                  <option value="true">Activo</option>
                  <option value="false">Inactivo</option>
                </select>
              </div>

              {deactivating && (
                <div className="flex items-start gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3">
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" />

                  <div className="space-y-1 text-sm">
                    <p className="font-semibold">
                      Desactivación del entrenador
                    </p>

                    <p className="text-muted-foreground">
                      Se cerrarán sus sesiones y se bloqueará
                      su acceso. Sus alumnos, clases y rutinas
                      existentes se conservarán.
                    </p>
                  </div>
                </div>
              )}

              {emailChanged && (
                <div className="flex items-start gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3">
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" />

                  <p className="text-sm">
                    Al cambiar el correo electrónico, el
                    entrenador deberá iniciar sesión nuevamente
                    utilizando su nuevo correo.
                  </p>
                </div>
              )}
            </fieldset>

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="outline"
                disabled={saving}
                onClick={() => setOpen(false)}
              >
                Cancelar
              </Button>

              <Button type="submit" disabled={saving}>
                {saving && (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                )}

                {saving ? "Guardando..." : "Guardar cambios"}
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}