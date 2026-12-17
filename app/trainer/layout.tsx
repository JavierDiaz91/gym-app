import TrainerSidebar from "@/components/trainer/sidebar";
import { getSession } from "@/app/actions";
import { sql } from "@/lib/db";
import ThemeToggleBar from "@/components/ui/ThemeToggleBar";
import { redirect } from "next/navigation";

export default async function TrainerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSession();

  if (!session || session.role !== "trainer" || session.gymId == null) {
    redirect("/login");
  }

  const [gym] = await sql`
    SELECT status
    FROM public.gyms
    WHERE id = ${session.gymId}
    LIMIT 1
  `;

  if (!gym) {
    redirect("/login");
  }

  if (gym.status !== "active") {
    redirect("/cuenta-suspendida");
  }

  let trainerName = "";
  let showClasses = false;
  let enabledModules: string[] = [];
  if (session?.role === "trainer" && session.gymId != null) {
    const [access] = await sql`SELECT public.kivra_gym_module_enabled(${session.gymId}::integer, 'classes', 'trainer') AS enabled`;
    showClasses = access?.enabled === true;
    const moduleRows = await sql`SELECT module_code FROM public.saas_module_roles WHERE role = 'trainer' AND public.kivra_gym_module_enabled(${session.gymId}::integer, module_code, role)`;
    enabledModules = moduleRows.map(row => String(row.module_code));
    const rows = await sql`
      SELECT t.first_name, t.last_name
      FROM trainers t
      WHERE t.user_id = ${session.id} AND t.gym_id = ${session.gymId}
      LIMIT 1
    `;
    const trainer = rows[0];
    if (trainer) trainerName = [trainer.first_name, trainer.last_name].filter(Boolean).join(" ").trim();
  }

  const displayName = trainerName || session?.email || "Entrenador";

  return (
    <div className="relative flex min-h-dvh w-full min-w-0 flex-col bg-background text-foreground md:flex-row">
      {/* El sidebar de escritorio ocupa su propio espacio en el layout. */}
      <TrainerSidebar
        displayName={displayName}
        showClasses={showClasses}
        enabledModules={enabledModules}
      />

      {/* Un único scroll vertical permite mantener la navegación sticky. */}
      <main className="min-w-0 w-full flex-1 px-4 py-4 sm:px-6 md:w-0 lg:px-8 lg:py-6">
        {children}
      </main>

      <ThemeToggleBar />
    </div>
  );
}
