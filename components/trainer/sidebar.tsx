"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  CalendarDays,
  ClipboardList,
  Dumbbell,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings2,
  UserCheck,
  Users,
} from "lucide-react";

import { logoutUser } from "@/app/actions";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

const navigation = [
  { name: "Inicio", shortName: "Inicio", href: "/trainer", icon: LayoutDashboard, group: "main", module: null },
  { name: "Mis alumnos", shortName: "Alumnos", href: "/trainer/alumnos", icon: Users, group: "main", module: "members" },
  { name: "Planificador deportivo", shortName: "Rutinas", href: "/trainer/rutinas/planes", icon: ClipboardList, group: "main", module: "training" },
  { name: "Mis ejercicios", shortName: "Ejercicios", href: "/trainer/ejercicios", icon: Dumbbell, group: "tools", module: "training" },
  { name: "Asignación grupal", shortName: "Asignar", href: "/trainer/asignar-masivo", icon: UserCheck, group: "tools", module: "training" },
  { name: "Mis clases", shortName: "Clases", href: "/trainer/clases", icon: CalendarDays, group: "tools", module: null },
  { name: "Mis categorías", shortName: "Categorías", href: "/trainer/mis-categorias", icon: Settings2, group: "tools", module: "categories" },
] as const;

type NavigationItem = (typeof navigation)[number];

function Brand() {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <div className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-primary/20 bg-primary/10 text-primary">
        <Dumbbell aria-hidden="true" className="size-5 -rotate-45" strokeWidth={1.8} />
      </div>
      <div className="min-w-0">
        <p className="text-base font-semibold leading-tight tracking-tight text-white">Kivra</p>
        <p className="mt-0.5 text-xs text-slate-400">Entrenador</p>
      </div>
    </div>
  );
}

export default function TrainerSidebar({
  displayName,
  showClasses = true,
  enabledModules = [],
}: {
  displayName: string;
  showClasses?: boolean;
  enabledModules?: string[];
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState("");

  const initials = (displayName.includes("@")
    ? displayName.slice(0, 2)
    : displayName.trim().split(/\s+/).slice(0, 2).map((part) => part.charAt(0)).join("")
  ).toUpperCase() || "EN";

  const visible = navigation.filter((item) =>
    (item.href !== "/trainer/clases" || showClasses) &&
    (!item.module || enabledModules.includes(item.module))
  );
  const primary = visible.filter((item) => item.group === "main");
  const secondary = visible.filter((item) => item.group === "tools");

  function isActive(item: NavigationItem) {
    if (item.href === "/trainer") return pathname === "/trainer";
    if (item.href === "/trainer/rutinas/planes") {
      return pathname === "/trainer/rutinas" || pathname.startsWith("/trainer/rutinas/");
    }
    return pathname === item.href || pathname.startsWith(item.href + "/");
  }

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    setLogoutError("");

    try {
      await logoutUser();
      setOpen(false);
      router.push("/login");
      router.refresh();
    } catch (error) {
      console.error("Error al cerrar sesión:", error);
      setLogoutError("No se pudo cerrar sesión. Intentá nuevamente.");
    } finally {
      setLoggingOut(false);
    }
  }

  function renderLinks(items: NavigationItem[]) {
    return items.map((item) => {
      const Icon = item.icon;
      const active = isActive(item);
      return (
        <Link
          key={item.href}
          href={item.href}
          onClick={() => setOpen(false)}
          aria-current={active ? "page" : undefined}
          className={`flex min-h-11 min-w-0 items-center gap-3 rounded-xl border px-3 py-2.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
            active
              ? "border-primary/20 bg-primary/10 font-semibold text-primary"
              : "border-transparent font-medium text-slate-300 hover:bg-white/5 hover:text-white"
          }`}
        >
          <Icon aria-hidden="true" className="size-[18px] shrink-0" strokeWidth={1.8} />
          <span className="min-w-0 leading-snug">{item.name}</span>
        </Link>
      );
    });
  }

  function renderProfile() {
    return (
      <div className="space-y-2">
        <div className="flex min-w-0 items-center gap-3 rounded-xl border border-white/10 bg-white/[0.035] p-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-full border border-primary/20 bg-primary/10 text-sm font-semibold text-primary">
            {initials}
          </div>
          <div className="min-w-0 flex-1">
            <p title={displayName} className="truncate text-sm font-semibold text-white">{displayName}</p>
            <p className="mt-0.5 text-xs text-slate-400">Entrenador</p>
          </div>
        </div>
        <button
          type="button"
          disabled={loggingOut}
          onClick={handleLogout}
          className="flex min-h-11 w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-slate-300 transition-colors hover:bg-rose-500/10 hover:text-rose-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50"
        >
          <LogOut aria-hidden="true" className="size-4 shrink-0" />
          {loggingOut ? "Cerrando sesión..." : "Cerrar sesión"}
        </button>
        {logoutError && <p role="alert" className="px-3 text-xs text-rose-300">{logoutError}</p>}
      </div>
    );
  }

  function renderNavigation() {
    return (
      <nav aria-label="Menú del entrenador" className="min-w-0 space-y-5">
        <div className="space-y-1">{renderLinks(primary)}</div>
        {secondary.length > 0 && (
          <div className="space-y-1">
            <p className="mb-2 px-3 text-xs font-medium text-slate-400">Herramientas</p>
            {renderLinks(secondary)}
          </div>
        )}
      </nav>
    );
  }

  return (
    <>
      {/* Escritorio: navegación fija dentro del viewport */}
      <aside className="hidden h-dvh w-64 shrink-0 flex-col border-r border-white/[0.07] bg-[#071827] text-slate-300 md:sticky md:top-0 md:flex md:self-start">
        <div className="shrink-0 border-b border-white/[0.07] px-5 py-5">
          <Brand />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-3 py-4">
          {renderNavigation()}
        </div>
        <div className="shrink-0 border-t border-white/[0.07] p-3">
          {renderProfile()}
        </div>
      </aside>

      {/* Celular: accesos frecuentes y menú completo */}
      <header className="sticky top-0 z-40 shrink-0 border-b border-white/[0.07] bg-[#071827] text-slate-300 md:hidden">
        <div className="flex min-h-16 items-center justify-between gap-3 px-4 py-2">
          <Brand />

          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <button
                type="button"
                aria-label="Abrir menú del entrenador"
                className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border border-white/10 bg-white/[0.035] px-3 text-sm font-medium text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <Menu aria-hidden="true" className="size-5" />
                Menú
              </button>
            </DialogTrigger>

            <DialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-sm overflow-y-auto rounded-2xl border-white/10 bg-[#071827] p-4 text-slate-300 sm:max-w-sm">
              <DialogTitle className="pr-8 text-lg text-white">Menú del entrenador</DialogTitle>
              <DialogDescription className="sr-only">Accesos a los módulos habilitados y a tu cuenta.</DialogDescription>
              {renderNavigation()}
              <div className="border-t border-white/10 pt-4">
                {renderProfile()}
              </div>
            </DialogContent>
          </Dialog>
        </div>

        <nav aria-label="Accesos rápidos" className="flex gap-1 border-t border-white/[0.06] px-3 py-1.5">
          {primary.map((item) => {
            const Icon = item.icon;
            const active = isActive(item);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-12 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  active ? "bg-primary/10 text-primary" : "text-slate-300 hover:bg-white/5"
                }`}
              >
                <Icon aria-hidden="true" className="size-4 shrink-0" />
                <span className="truncate">{item.shortName}</span>
              </Link>
            );
          })}
        </nav>
      </header>
    </>
  );
}
