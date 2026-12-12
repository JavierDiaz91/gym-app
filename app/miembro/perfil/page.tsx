import { getSession } from "@/app/actions";
import { redirect } from "next/navigation";
import { sql } from "@/lib/db";
import { Lock } from "lucide-react";
import { AvatarUpload } from "@/components/member/avatar-upload";
import { ChangePasswordForm } from "@/components/member/change-password-form";
import { ProfileForm, type ProfileData } from "./profile-form";

export default async function ProfilePage() {
  const session = await getSession();
  if (!session || session.role !== "member" || session.gymId == null) redirect("/login");

  let member: (ProfileData & { avatar_url: string | null }) | undefined;
  try {
    const result = await sql`
      SELECT m.first_name, m.last_name, m.phone, m.dni,
        m.date_of_birth::text AS date_of_birth, m.gender, m.address,
        m.emergency_contact, m.emergency_phone, m.avatar_url, u.email
      FROM public.members m
      JOIN public.users u ON u.id = m.user_id AND u.gym_id = m.gym_id
      WHERE m.user_id = ${session.id} AND m.gym_id = ${session.gymId}
      LIMIT 1
    `;
    const rows = Array.isArray(result) ? result : (result as any).rows || [];
    member = rows[0];
  } catch {
    console.error("No se pudo obtener el perfil del alumno");
  }
  if (!member) return <div role="alert" className="rounded-2xl border bg-card p-6 text-sm">No pudimos cargar tu perfil. Volvé a intentar recargando la página.</div>;
  const initials = `${member.first_name?.[0] || ""}${member.last_name?.[0] || ""}`.toUpperCase() || "A";
  const { avatar_url, ...profile } = member;
  return (
    <main className="mx-auto w-full max-w-4xl space-y-5 pb-6">
      <header><p className="text-xs font-semibold uppercase tracking-widest text-primary">Mi cuenta Kivra</p><h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">Mi perfil</h1><p className="mt-1 text-sm text-muted-foreground">Administrá tus datos personales y tu cuenta.</p></header>
      <section className="flex flex-col items-center gap-4 rounded-2xl border bg-gradient-to-br from-card to-primary/5 p-5 text-center sm:p-8">
        <AvatarUpload initialImage={avatar_url ?? ""} initials={initials} />
        <div className="min-w-0"><h2 className="break-words text-xl font-bold">{member.first_name} {member.last_name}</h2><p className="break-all text-sm text-muted-foreground">{member.email || session.email || ""}</p></div>
      </section>
      <ProfileForm profile={profile} />
      <section className="space-y-5 rounded-2xl border bg-card p-4 sm:p-6">
        <div className="flex items-center gap-3"><span className="rounded-xl bg-primary/10 p-3 text-primary"><Lock className="size-5" /></span><div><h2 className="font-semibold">Seguridad de la cuenta</h2><p className="text-sm text-muted-foreground">Actualizá tu contraseña de acceso.</p></div></div>
        <ChangePasswordForm />
      </section>
    </main>
  );
}
