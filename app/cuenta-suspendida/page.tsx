import { ShieldAlert, LogOut } from "lucide-react";
import { logoutUser } from "@/app/actions";
import { redirect } from "next/navigation";

export default function CuentaSuspendidaPage() {
  async function cerrarSesion() {
    "use server";

    await logoutUser();
    redirect("/login");
  }

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-card border border-border rounded-2xl p-8 text-center shadow-xl space-y-5">

        <div className="w-16 h-16 rounded-full bg-rose-500/10 text-rose-500 flex items-center justify-center mx-auto">
          <ShieldAlert className="w-8 h-8" />
        </div>

        <h1 className="text-2xl font-bold text-foreground">
          Gimnasio suspendido
        </h1>

        <p className="text-sm text-muted-foreground leading-relaxed">
          El acceso a este gimnasio se encuentra suspendido
          temporalmente por cuestiones administrativas o de
          suscripción.
        </p>

        <p className="text-sm text-muted-foreground">
          Contactá con la administración de tu gimnasio
          o con el equipo de soporte de Kivra.
        </p>

        <div className="pt-3">
          <form action={cerrarSesion}>
            <button
              type="submit"
              className="w-full flex items-center justify-center gap-2 border border-border rounded-xl px-4 py-3 text-sm font-semibold text-foreground hover:bg-muted transition-colors"
            >
              <LogOut className="w-4 h-4" />
              Cerrar sesión
            </button>
          </form>
        </div>

        <p className="text-xs text-muted-foreground">
          Kivra · Gestión de gimnasios
        </p>

      </div>
    </div>
  );
}