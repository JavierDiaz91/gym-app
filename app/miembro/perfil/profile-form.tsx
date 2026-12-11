"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { User, Phone, HeartPulse, Save, Loader2, CheckCircle2 } from "lucide-react";
import { updateProfile } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export interface ProfileData {
  first_name: string;
  last_name: string;
  email: string | null;
  phone: string | null;
  dni: string | null;
  date_of_birth: string | null;
  gender: string | null;
  address: string | null;
  emergency_contact: string | null;
  emergency_phone: string | null;
}

function Section({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) {
  return <section className="min-w-0 space-y-5 rounded-2xl border bg-card p-4 sm:p-6"><div className="flex items-center gap-3"><span className="rounded-xl bg-primary/10 p-3 text-primary">{icon}</span><h2 className="font-semibold">{title}</h2></div><div className="grid gap-4 sm:grid-cols-2">{children}</div></section>;
}
function Field({ name, label, value, type = "text", required = false, maxLength, inputMode, readOnly = false }: { name: string; label: string; value: string | null; type?: string; required?: boolean; maxLength?: number; inputMode?: "numeric" | "tel"; readOnly?: boolean }) {
  return <div className="min-w-0 space-y-2"><Label htmlFor={`profile-${name}`}>{label}</Label><Input id={`profile-${name}`} name={name} type={type} defaultValue={value ?? ""} required={required} maxLength={maxLength} inputMode={inputMode} readOnly={readOnly} className={`h-11 min-w-0 ${readOnly ? "bg-muted text-muted-foreground" : ""}`} /></div>;
}
export function ProfileForm({ profile }: { profile: ProfileData }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    data.delete("email");
    setPending(true);
    setMessage(null);
    try {
      const result = await updateProfile(data);
      if (result?.error) setMessage({ error: true, text: result.error });
      else if (result?.success) {
        setMessage({ error: false, text: "Datos actualizados correctamente." });
        router.refresh();
      } else setMessage({ error: true, text: "No se pudo confirmar el guardado." });
    } catch {
      setMessage({ error: true, text: "No se pudieron guardar los datos. Volvé a intentar." });
    } finally { setPending(false); }
  }
  return <form onSubmit={submit} className="space-y-4" aria-busy={pending}>
    <fieldset disabled={pending} className="min-w-0 space-y-4">
      <Section title="Datos personales" icon={<User className="size-5" />}>
        <Field name="firstName" label="Nombre" value={profile.first_name} required maxLength={100} />
        <Field name="lastName" label="Apellido" value={profile.last_name} required maxLength={100} />
        <Field name="dni" label="DNI (opcional)" value={profile.dni} inputMode="numeric" />
        <Field name="dateOfBirth" label="Fecha de nacimiento" value={profile.date_of_birth} type="date" />
        <Field name="gender" label="Género (opcional)" value={profile.gender} maxLength={50} />
      </Section>
      <Section title="Información de contacto" icon={<Phone className="size-5" />}>
        <Field name="email" label="Correo de acceso" value={profile.email} type="email" readOnly />
        <Field name="phone" label="Teléfono" value={profile.phone} type="tel" maxLength={30} />
        <Field name="address" label="Domicilio" value={profile.address} maxLength={250} />
      </Section>
      <Section title="Contacto de emergencia" icon={<HeartPulse className="size-5" />}>
        <Field name="emergencyContact" label="Persona de contacto" value={profile.emergency_contact} maxLength={150} />
        <Field name="emergencyPhone" label="Teléfono de emergencia" value={profile.emergency_phone} type="tel" maxLength={30} />
      </Section>
    </fieldset>
    {message && <div role={message.error ? "alert" : "status"} className={`flex items-center gap-2 rounded-xl border p-3 text-sm ${message.error ? "border-destructive/30 text-destructive" : "border-emerald-500/30 text-emerald-700 dark:text-emerald-400"}`}>{!message.error && <CheckCircle2 className="size-4 shrink-0" />}{message.text}</div>}
    <Button type="submit" disabled={pending} className="h-11 w-full gap-2 sm:w-auto">{pending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}{pending ? "Guardando..." : "Guardar cambios"}</Button>
  </form>;
}
