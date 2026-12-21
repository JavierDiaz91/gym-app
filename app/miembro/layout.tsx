import React from "react";
import MemberSidebar from "@/components/member/sidebar";
import { MemberNotificationCenter } from "@/components/member/notification-center";
import { getSession } from "@/app/actions";
import { redirect } from "next/navigation";
import { sql } from "@/lib/db";

export default async function MemberLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSession();

  // Validar autenticación, rol y gimnasio asociado
  if (!session || session.role !== "member" || session.gymId == null) {
    redirect("/login");
  }

  // Verificar el estado actual del gimnasio en Neon
  const [gym] = await sql`
    SELECT status
    FROM public.gyms
    WHERE id = ${session.gymId}
    LIMIT 1
  `;

  if (!gym) {
    redirect("/login");
  }

  // Bloquear el acceso si el gimnasio no está activo
  if (gym.status !== "active") {
    redirect("/cuenta-suspendida");
  }

  // Obtener los módulos habilitados
  const moduleRows = await sql`
    SELECT module_code
    FROM public.saas_module_roles
    WHERE role = 'member'
      AND public.kivra_gym_module_enabled(
        ${session.gymId}::integer,
        module_code,
        role
      )
  `;

  const enabledModules = moduleRows.map(
    row => String(row.module_code)
  );

  // Verificar el beneficio de clases
  const [classBenefit] = await sql`
    SELECT 1 FROM members m
    JOIN subscriptions sub ON sub.member_id = m.id
    JOIN membership_plans p
      ON p.id = sub.plan_id
      AND p.gym_id = m.gym_id
    WHERE m.user_id = ${session.id}
      AND m.gym_id = ${session.gymId}
      AND public.kivra_gym_module_enabled(
        m.gym_id, 'classes', 'member'
      )
      AND p.includes_classes = true
      AND sub.status IN ('active', 'scheduled')
      AND sub.payment_status = 'paid'
      AND sub.end_date > public.kivra_today()
    LIMIT 1
  `;

  const userData = {
    name: session.email.split("@")[0] || "Alumno",
    email: session.email,
  };

  return (
    <div className="flex flex-col md:flex-row min-h-screen bg-background">
      <MemberSidebar
        user={userData}
        showClasses={Boolean(classBenefit)}
        enabledModules={enabledModules}
      />

      <main className="flex-1 w-full min-w-0 p-4 md:p-8 overflow-y-auto">
        <div className="mx-auto mb-2 flex w-full max-w-6xl justify-end">
          <MemberNotificationCenter key={`${session.gymId}:${session.id}`} />
        </div>
        {children}
      </main>
    </div>
  );
}
