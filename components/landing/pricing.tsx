
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  SlidersHorizontal,
} from "lucide-react";
import { Button } from "@/components/ui/button";

const benefits = [
  "Gestión administrativa y deportiva",
  "Módulos configurables por gimnasio",
  "Acceso para administradores, entrenadores y alumnos",
  "Gestión de membresías, cobros y asistencias",
  "Acompañamiento durante la implementación",
  "Actualizaciones de la plataforma",
];

export function Pricing() {
  return (
    <section
      id="planes"
      className="scroll-mt-24 border-t border-white/[0.06] bg-[#071320] pt-16 pb-8 text-white lg:pt-24 lg:pb-10"
    >
      <div className="mx-auto max-w-7xl px-6 sm:px-8">

        {/* Encabezado */}
        <div className="mx-auto mb-12 max-w-3xl text-center">
          <span className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-300">
            Planes comerciales
          </span>

          <h2 className="mt-5 text-4xl font-semibold leading-[1.1] tracking-[-0.045em] sm:text-5xl">
            Tu gimnasio es único.
            <span className="mt-1 block text-cyan-300">
              Tu solución también.
            </span>
          </h2>

          <p className="mt-5 text-base leading-7 text-slate-400 sm:text-lg">
            Elegí una plataforma que se adapte a tu forma
            de trabajar y a las necesidades de tu gimnasio.
          </p>
        </div>

        {/* Propuesta comercial */}
        <div className="relative overflow-hidden rounded-[32px] border border-cyan-400/20 bg-[#0c1e2d] p-7 sm:p-10 lg:p-14">

          <div className="pointer-events-none absolute -left-20 top-0 h-80 w-80 rounded-full bg-cyan-400/[0.07] blur-[120px]" />

          <div className="relative grid items-center gap-10 lg:grid-cols-2 lg:gap-16">

            <div>
              <div className="mb-6 flex h-14 w-14 items-center justify-center rounded-2xl border border-cyan-400/20 bg-cyan-400/10">
                <SlidersHorizontal className="h-7 w-7 text-cyan-300" />
              </div>

              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-cyan-300">
                Kivra para tu gimnasio
              </p>

              <h3 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">
                Una solución a tu medida.
              </h3>

              <p className="mt-5 max-w-lg text-base leading-7 text-slate-400">
                Conocemos las necesidades de tu gimnasio
                y te ayudamos a elegir una configuración
                adecuada para tu operación diaria.
              </p>

              <Button
                size="lg"
                className="mt-8 h-auto min-h-12 w-full whitespace-normal rounded-xl bg-[#00d5d0] px-6 py-3 font-semibold text-[#071320] hover:bg-[#2ae8e2] sm:w-auto"
                asChild
              >
                <Link href="#contacto">
                  Solicitar propuesta comercial
                  <ArrowRight className="ml-2 h-4 w-4 shrink-0" />
                </Link>
              </Button>
            </div>

            {/* Beneficios */}
            <div className="border-t border-white/10 pt-8 lg:border-l lg:border-t-0 lg:pl-10 lg:pt-0">
              <p className="mb-6 text-sm font-semibold text-white">
                Adaptamos Kivra a tu negocio
              </p>

              <ul className="space-y-5">
                {benefits.map((benefit) => (
                  <li
                    key={benefit}
                    className="flex items-start gap-3"
                  >
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-cyan-300" />

                    <span className="text-sm leading-6 text-slate-300 sm:text-base">
                      {benefit}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

          </div>
        </div>

        <p className="mt-7 text-center text-sm text-slate-400">
          Una plataforma. Diferentes necesidades. Una gestión conectada.
        </p>

      </div>
    </section>
  );
}
