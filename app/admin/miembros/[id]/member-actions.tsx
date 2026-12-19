"use client";


import { useState, useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
} from "@/components/ui/dialog";
import { PauseCircle, UserCheck, Trash2, Pencil, CreditCard } from "lucide-react";
import {
  updateMemberStatusAction,
  deleteMemberAction,
  updateMemberAction,
  createSubscription,
  getMembershipPlans,
  getTrainers,
  setMemberTrainerFromAdmin,
} from "@/app/actions";
import type { Member } from "@/app/types/member";

interface MembershipOption {
  id: number;
  name: string;
  price: number;
}

interface TrainerOption { id: number; first_name: string; last_name: string; is_active: boolean; }

interface MemberActionsProps {
  member: Member;
  memberships?: MembershipOption[];
  section?: "primary" | "administrative";
}

export function MemberActions({ member, memberships: initialMemberships = [], section = "primary" }: MemberActionsProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [isOpen, setIsOpen] = useState(false);
  const [isRenewOpen, setIsRenewOpen] = useState(false);
  const [renewPlanId, setRenewPlanId] = useState("");
  const [trainers, setTrainers] = useState<TrainerOption[]>([]);
  const [trainerId, setTrainerId] = useState(String(member.trainer_id ?? ""));
  const [membershipsList, setMembershipsList] = useState<MembershipOption[]>(initialMemberships);

  const initialForm = () => ({
    first_name: member.first_name || "",
    last_name: member.last_name || "",
    email: member.email || "",
    phone: member.phone || "",
    dni: member.dni || "",
    date_of_birth: member.date_of_birth ? new Date(member.date_of_birth).toISOString().slice(0, 10) : "",
    gender: member.gender || "",
    address: member.address || "",
    emergency_contact: member.emergency_contact || "",
    emergency_phone: member.emergency_phone || "",
  });
  const [formData, setFormData] = useState(initialForm);
  const [editError, setEditError] = useState("");

  useEffect(() => {
  if (isRenewOpen) {
    const fetchMemberships = async () => {
      try {
        const plans = await getMembershipPlans();
        setMembershipsList(plans.map((plan) => ({
          id: Number(plan.id),
          name: String(plan.name),
          price: Number(plan.price),
        })));
      } catch (error) {
        console.error("Error al obtener membresías:", error);
      }
    };

    fetchMemberships();
  }
}, [isRenewOpen, member.id]);

  useEffect(() => {
    if (!isOpen) return;
    getTrainers().then((rows) => setTrainers(rows)).catch(() => setTrainers([]));
    setTrainerId(String(member.trainer_id ?? ""));
  }, [isOpen, member.trainer_id]);

  const handleStatusChange = (newStatus: string) => {
    startTransition(async () => {
      const res = await updateMemberStatusAction(member.id, newStatus);
      if (res?.success) {
        router.refresh();
      } else {
        alert(res?.error || "Error al cambiar estado");
      }
    });
  };

  const handleDelete = () => {
    if (!confirm("¿Estás seguro de que querés eliminar a este miembro?")) return;

    startTransition(async () => {
      const res = await deleteMemberAction(member.id);
      if (res?.success) {
        router.push("/admin/miembros");
        router.refresh();
      } else {
        alert(res?.error || "Error al eliminar miembro");
      }
    });
  };

  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      setEditError("");
      const res = await updateMemberAction(member.id, {
        ...formData,
      });

      if (res?.success) {
        const selected = trainerId ? Number(trainerId) : null;
        if (String(selected ?? "") !== String(member.trainer_id ?? "")) {
          const assigned = await setMemberTrainerFromAdmin(member.id, selected);
          if (!assigned.success) {
            setEditError("Datos personales guardados. No se pudo cambiar el entrenador: " + (assigned.error || "Intentá nuevamente."));
            router.refresh();
            return;
          }
        }
        setIsOpen(false);
        router.refresh();
      } else {
        setEditError(res?.error || "Error al guardar cambios");
      }
    });
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      {section === "primary" && <>
      {/* Modal Editar */}
      <Dialog open={isOpen} onOpenChange={(open) => { if (isPending) return; if (open) { setFormData(initialForm()); setEditError(""); setTrainerId(String(member.trainer_id ?? "")); } setIsOpen(open); }}>
        <DialogTrigger asChild>
          <Button size="sm" className="gap-1.5">
            <Pencil className="w-4 h-4" /> Editar ficha
          </Button>
        </DialogTrigger>
        <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-[680px]">
          <form onSubmit={handleEditSubmit}>
            <DialogHeader>
              <DialogTitle>Editar datos del miembro</DialogTitle>
            </DialogHeader>
            <div className="grid gap-4 py-4 sm:grid-cols-2">
              {([
                ["first_name", "Nombre", "text", true, 100],
                ["last_name", "Apellido", "text", true, 100],
                ["dni", "DNI (opcional)", "text", false, undefined],
                ["date_of_birth", "Fecha de nacimiento", "date", false, undefined],
                ["gender", "Género (opcional)", "text", false, 20],
                ["email", "Correo electrónico", "email", true, 255],
                ["phone", "Teléfono", "tel", false, 20],
                ["address", "Domicilio", "text", false, 250],
                ["emergency_contact", "Contacto de emergencia", "text", false, 100],
                ["emergency_phone", "Teléfono de emergencia", "tel", false, 20],
              ] as const).map(([key, label, type, required, maxLength]) => (
                <div key={key} className="grid min-w-0 gap-2">
                  <Label htmlFor={key}>{label}</Label>
                  <Input id={key} type={type} required={required} maxLength={maxLength}
                    readOnly={key === "email"} disabled={isPending}
                    value={formData[key]}
                    onChange={(e) => setFormData(prev => ({ ...prev, [key]: e.target.value }))} />
                </div>
              ))}
              <div className="grid gap-2">
                <Label htmlFor="trainer_id">Entrenador asignado</Label>
                <select id="trainer_id" value={trainerId} onChange={(e) => setTrainerId(e.target.value)}
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm">
                  <option value="">Sin entrenador</option>
                  {trainerId && !trainers.some(t => String(t.id) === trainerId) && <option value={trainerId}>Entrenador actual</option>}
                  {trainers.filter((t) => t.is_active || String(t.id) === trainerId).map((t) => (
                    <option key={t.id} value={t.id}>{t.first_name} {t.last_name}</option>
                  ))}
                </select>
              </div>
            </div>
            {editError && <p role="alert" className="mb-3 text-sm text-destructive">{editError}</p>}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={isPending}
                onClick={() => setIsOpen(false)}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending ? "Guardando..." : "Guardar Cambios"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* La renovación es una operación independiente de la edición del socio. */}
      {member.upcoming_membership ? (
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-primary/25 bg-primary/5 px-3 py-2 text-xs font-medium text-primary">
          <CreditCard className="size-4"/> Renovación ya programada
        </span>
      ) : <Dialog open={isRenewOpen} onOpenChange={setIsRenewOpen}>
        <DialogTrigger asChild>
          <Button variant="outline" size="sm" className="gap-1.5">
            <CreditCard className="w-4 h-4" /> Renovar membresía
          </Button>
        </DialogTrigger>
        <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-[480px]">
          <form onSubmit={(event) => {
            event.preventDefault();
            const planId = Number(renewPlanId);
            if (!Number.isInteger(planId) || planId <= 0) return;
            startTransition(async () => {
              const result = await createSubscription(member.id, planId);
              if (result?.success) {
                setIsRenewOpen(false);
                setRenewPlanId("");
                router.refresh();
              } else {
                alert(result?.error || "No se pudo programar la renovación");
              }
            });
          }}>
            <DialogHeader>
              <DialogTitle>Renovar membresía</DialogTitle>
            </DialogHeader>
            <div className="grid gap-4 py-4">
              <p className="text-sm text-muted-foreground">
                La nueva membresía comienza cuando termina la actual.
                Se registra pendiente de pago; no se cobra automáticamente.
              </p>
              <div className="grid gap-2">
                <Label htmlFor="renew_plan_id">Plan de la nueva membresía</Label>
                <select id="renew_plan_id" required value={renewPlanId}
                  onChange={(event) => setRenewPlanId(event.target.value)}
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm">
                  <option value="">Seleccioná un plan</option>
                  {membershipsList.map((plan) => (
                    <option key={plan.id} value={plan.id}>
                      {plan.name} (${Number(plan.price).toLocaleString("es-AR")})
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setIsRenewOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={isPending || !renewPlanId}>
                {isPending ? "Programando..." : "Programar renovación"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>}

      </>}
      {section === "administrative" && <>
      {/* Suspender / Reactivar */}
      {member.status === "active" ? (
        <Button
          variant="outline"
          size="sm"
          disabled={isPending}
          onClick={() => handleStatusChange("suspended")}
          className="text-warning border-warning/30 hover:bg-warning/10"
        >
          <PauseCircle className="w-4 h-4 mr-1.5" /> Suspender
        </Button>
      ) : (
        <Button
          variant="outline"
          size="sm"
          disabled={isPending}
          onClick={() => handleStatusChange("active")}
          className="text-success border-success/30 hover:bg-success/10"
        >
          <UserCheck className="w-4 h-4 mr-1.5" /> Reactivar
        </Button>
      )}

      {/* Eliminar */}
      <Button
        variant="outline"
        size="sm"
        disabled={isPending}
        onClick={handleDelete}
        className="text-destructive border-destructive/30 hover:bg-destructive/10"
      >
        <Trash2 className="w-4 h-4 mr-1.5" /> Eliminar
      </Button>
      </>}
    </div>
  );
}