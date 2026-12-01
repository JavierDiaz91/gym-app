
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { CertificationBadge } from "./certification-badge";
import {
  ArrowRight,
  Users,
  CreditCard,
  QrCode,
  Dumbbell,
  CalendarDays,
  SlidersHorizontal,
  ShieldCheck,
  Smartphone,
} from "lucide-react";

const features = [
  { icon: Users, label: "Alumnos y membresías" },
  { icon: CreditCard, label: "Cobros y renovaciones" },
  { icon: QrCode, label: "Control de ingresos" },
  { icon: Dumbbell, label: "Planificación deportiva" },
  { icon: CalendarDays, label: "Clases y reservas" },
  { icon: SlidersHorizontal, label: "Módulos personalizables" },
];

export function Hero() {
  return (
    <section
      id="producto"
      className="relative scroll-mt-20 overflow-hidden bg-[#071320] pt-20 text-white"
    >
      {/* Fondo ambiental */}
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute left-0 top-20 h-96 w-96 rounded-full bg-blue-600/15 blur-[140px]" />
        <div className="absolute right-0 top-10 h-96 w-96 rounded-full bg-cyan-400/10 blur-[140px]" />
      </div>

      <div className="relative mx-auto grid max-w-7xl items-center gap-10 px-6 py-10 sm:px-8 lg:grid-cols-2 lg:gap-14 lg:py-14">

        <div className="flex justify-center sm:justify-end lg:col-span-2 lg:-mb-12">
  <CertificationBadge variant="hero" />
</div>

        {/* Presentación comercial */}
        
        <div>
          <p className="mb-5 text-xs font-semibold uppercase tracking-[0.2em] text-cyan-300">
            Software de gestión de gimnasios
          </p>

          <h1 className="text-4xl font-semibold leading-[1.05] tracking-[-0.055em] sm:text-5xl lg:text-6xl xl:text-7xl">
            Tu gimnasio.
            <span className="block bg-gradient-to-r from-sky-400 via-cyan-300 to-[#00d5d0] bg-clip-text text-transparent">
              Todo conectado.
            </span>
          </h1>

          <p className="mt-6 max-w-xl text-base leading-7 text-slate-300 sm:text-lg sm:leading-8">
            Gestioná tu gimnasio, conectá a tus entrenadores
            y mejorá la experiencia de tus alumnos.
            Toda tu operación en una única plataforma.
          </p>

          {/* Acciones principales */}
          <div className="mt-7 flex flex-col gap-3 sm:flex-row">
            <Button
              size="lg"
              className="h-12 rounded-xl bg-[#00d5d0] px-6 font-semibold text-[#071320] transition-colors hover:bg-[#2ae8e2]"
              asChild
            >
              <Link href="#contacto">
                Solicitar una demo
                <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
            </Button>

            <Button
              size="lg"
              variant="outline"
              className="h-12 rounded-xl border-white/20 bg-transparent px-6 text-white hover:bg-white/10 hover:text-white"
              asChild
            >
              <Link href="#modulos">
                Explorar Kivra
              </Link>
            </Button>
          </div>

          {/* Beneficios */}
          <div className="mt-7 flex flex-wrap gap-x-6 gap-y-3 text-sm text-slate-400">
            <span className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 shrink-0 text-cyan-300" />
              Accesos por rol
            </span>

            <span className="flex items-center gap-2">
              <Smartphone className="h-4 w-4 shrink-0 text-cyan-300" />
              Desde cualquier dispositivo
            </span>
          </div>
        </div>

        {/* Ecosistema Kivra */}
        <div className="relative mx-auto w-full max-w-xl">
          <div className="pointer-events-none absolute -inset-5 rounded-full bg-cyan-400/10 blur-3xl" />

          <div className="relative rounded-[28px] border border-white/10 bg-[#0b1b2b] p-5 shadow-2xl shadow-black/20 sm:p-7">

            {/* Encabezado */}
            <div className="border-b border-white/10 pb-5">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-300">
                Ecosistema Kivra
              </p>

              <h2 className="mt-3 text-xl font-semibold tracking-tight sm:text-2xl">
                Una plataforma. Toda tu gestión.
              </h2>

              <p className="mt-2 text-sm leading-6 text-slate-400">
                Administración, entrenamiento y comunidad.
              </p>
            </div>

            {/* Funcionalidades */}
            <div className="mt-3 divide-y divide-white/[0.07]">
              {features.map((feature) => (
                <div
                  key={feature.label}
                  className="flex items-center gap-4 py-2.5"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-cyan-400/10">
                    <feature.icon className="h-4 w-4 text-cyan-300" />
                  </div>

                  <span className="text-sm font-medium text-slate-200">
                    {feature.label}
                  </span>
                </div>
              ))}
            </div>

            {/* Perfiles disponibles */}
            <div className="mt-3 border-t border-white/10 pt-4">
              <p className="text-center text-xs leading-6 text-slate-400">
                Administradores · Entrenadores · Alumnos
              </p>
            </div>
          </div>
        </div>

      </div>
    </section>
  );
}
