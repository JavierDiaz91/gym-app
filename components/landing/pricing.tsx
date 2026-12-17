
import Link from "next/link"

import {
  ArrowRight,
  CheckCircle2,
  SlidersHorizontal,
  Handshake,
  TrendingUp,
} from "lucide-react"

import { Button } from "@/components/ui/button"

const benefits = [
  "Gestión administrativa y deportiva",
  "Módulos configurables por gimnasio",
  "Acceso para administradores, entrenadores y alumnos",
  "Gestión de membresías, cobros y asistencias",
  "Acompañamiento durante la implementación",
  "Actualizaciones de la plataforma",
]

const advantages = [
  {
    icon: SlidersHorizontal,
    title: "Flexible",
    description: "Adaptado a tu gimnasio",
  },
  {
    icon: Handshake,
    title: "Acompañamiento",
    description: "Durante la implementación",
  },
  {
    icon: TrendingUp,
    title: "Escalable",
    description: "Acompaña tu crecimiento",
  },
]

export function Pricing() {
  return (
    <section
      id="planes"
      className="relative isolate scroll-mt-24 overflow-hidden border-t border-white/[0.06] bg-[#081522] py-9 text-white sm:py-12 lg:py-14"
    >
      {/* Iluminación ambiental */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 overflow-hidden"
      >
        <div className="absolute left-1/2 top-0 h-72 w-[min(800px,100vw)] -translate-x-1/2 rounded-full bg-[#00d5d0]/[0.06] blur-[120px]" />
      </div>

      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10">

        {/* Encabezado */}
        <div className="mx-auto mb-6 max-w-3xl text-center sm:mb-8">

          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#00d5d0]">
            Planes comerciales
          </p>

          <h2 className="mt-2.5 text-3xl font-semibold leading-tight tracking-[-0.045em] sm:text-4xl lg:text-[2.75rem]">

            Tu gimnasio es único.{" "}

            <span className="bg-gradient-to-r from-sky-400 to-[#00d5d0] bg-clip-text text-transparent">
              Tu solución también.
            </span>

          </h2>

          <p className="mx-auto mt-3 max-w-2xl text-sm leading-relaxed text-slate-400 sm:text-base">
            Elegí una plataforma que se adapte a tu forma
            de trabajar y a las necesidades de tu gimnasio.
          </p>

        </div>

        {/* Propuesta comercial */}
        <div className="relative overflow-hidden rounded-2xl border border-[#00d5d0]/20 bg-gradient-to-br from-[#0d2430] via-[#0d2030] to-[#091522] shadow-lg shadow-black/15">

          <div
            aria-hidden="true"
            className="pointer-events-none absolute -left-24 -top-24 size-80 rounded-full bg-[#00d5d0]/[0.06] blur-[100px]"
          />

          <div className="relative grid min-w-0 items-center gap-5 p-4 sm:p-6 lg:grid-cols-2 lg:gap-8 lg:p-8">

            {/* Presentación comercial */}
            <div className="min-w-0">

              <div className="mb-3 flex items-center gap-3">

                <div className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-[#00d5d0]/20 bg-[#00d5d0]/10">

                  <SlidersHorizontal
                    aria-hidden="true"
                    className="size-5 text-[#00d5d0]"
                    strokeWidth={1.7}
                  />

                </div>

                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#00d5d0]">
                  Kivra para tu gimnasio
                </p>

              </div>

              <h3 className="text-2xl font-semibold leading-tight tracking-[-0.04em] sm:text-3xl">
                Una solución a tu medida.
              </h3>

              <p className="mt-3 max-w-lg text-sm leading-relaxed text-slate-400 sm:text-base">
                Conocemos las necesidades de tu gimnasio
                y te ayudamos a elegir una configuración
                adecuada para tu operación diaria.
              </p>

              <Button
                size="lg"
                className="mt-5 h-auto min-h-12 w-full whitespace-normal rounded-xl bg-[#00d5d0] px-5 py-3 font-semibold text-[#071320] shadow-[0_0_25px_rgba(0,213,208,0.12)] transition-colors hover:bg-[#2ae8e2] sm:w-auto"
                asChild
              >
                <Link href="#contacto">

                  Solicitar propuesta comercial

                  <ArrowRight
                    aria-hidden="true"
                    className="ml-1 size-4 shrink-0"
                  />

                </Link>
              </Button>

              <p className="mt-3 text-xs leading-relaxed text-slate-400 sm:text-sm">
                Conocé la plataforma antes de decidir.
              </p>

            </div>

            {/* Beneficios incluidos */}
            <div className="min-w-0 rounded-xl border border-white/[0.08] bg-[#071320]/70 p-4 sm:p-5">

              <div className="mb-4 border-b border-white/[0.08] pb-3">

                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#00d5d0]">
                  Ecosistema Kivra
                </p>

                <h4 className="mt-1.5 text-lg font-semibold tracking-tight text-white">
                  Todo lo que tu gimnasio necesita.
                </h4>

              </div>

              <ul className="space-y-2.5">

                {benefits.map((benefit) => (
                  <li
                    key={benefit}
                    className="flex items-start gap-2.5"
                  >

                    <CheckCircle2
                      aria-hidden="true"
                      className="mt-0.5 size-4 shrink-0 text-[#00d5d0]"
                      strokeWidth={1.7}
                    />

                    <span className="text-sm leading-relaxed text-slate-300">
                      {benefit}
                    </span>

                  </li>
                ))}

              </ul>

            </div>

          </div>

          {/* Diferenciales comerciales */}
          <div className="relative grid grid-cols-1 divide-y divide-white/[0.08] border-t border-white/[0.08] bg-black/10 md:grid-cols-3 md:divide-x md:divide-y-0">

            {advantages.map(({ icon: Icon, title, description }) => (
              <div
                key={title}
                className="flex min-w-0 items-center gap-3 px-4 py-4 sm:px-5"
              >

                <div className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-[#00d5d0]/15 bg-[#00d5d0]/10">

                  <Icon
                    aria-hidden="true"
                    className="size-5 text-[#00d5d0]"
                    strokeWidth={1.7}
                  />

                </div>

                <div className="min-w-0">

                  <p className="text-sm font-semibold text-white">
                    {title}
                  </p>

                  <p className="mt-0.5 text-xs leading-relaxed text-slate-400 sm:text-sm">
                    {description}
                  </p>

                </div>

              </div>
            ))}

          </div>

        </div>

      </div>
    </section>
  )
}
