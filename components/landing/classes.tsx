
import {
  ShieldCheck,
  Building2,
  SlidersHorizontal,
  MonitorSmartphone,
  Cloud,
  TrendingUp,
  ArrowRight,
} from "lucide-react"

import Link from "next/link"

const principles = [
  {
    icon: ShieldCheck,
    title: "Seguridad y control de accesos",
    description:
      "Autenticación segura y permisos diferenciados para cada perfil de usuario.",
  },
  {
    icon: Building2,
    title: "Cada gimnasio, su propio espacio",
    description:
      "Información de alumnos, entrenadores y operaciones separada entre gimnasios.",
  },
  {
    icon: SlidersHorizontal,
    title: "Una plataforma que se adapta a vos",
    description:
      "Módulos configurables según las necesidades de tu organización.",
  },
  {
    icon: MonitorSmartphone,
    title: "Disponible en cualquier dispositivo",
    description:
      "Accedé desde tu computadora, tablet o celular.",
  },
  {
    icon: Cloud,
    title: "Toda tu gestión en la nube",
    description:
      "Acceso online, sin instalaciones locales y con actualizaciones centralizadas.",
  },
  {
    icon: TrendingUp,
    title: "Preparado para crecer",
    description:
      "Una plataforma que acompaña la evolución de tu negocio y tu equipo.",
  },
]

export function Classes() {
  return (
    <section
      id="diferenciales"
      className="relative isolate scroll-mt-20 overflow-hidden border-t border-white/[0.06] bg-[#071320] py-9 text-white sm:py-12 lg:py-14"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 overflow-hidden"
      >
        <div className="absolute left-1/2 top-0 h-72 w-[min(700px,100vw)] -translate-x-1/2 rounded-full bg-[#00d5d0]/[0.05] blur-[120px]" />
      </div>

      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10">

        {/* Encabezado */}
        <div className="mx-auto mb-6 max-w-3xl text-center sm:mb-8">

          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#00d5d0]">
            Tecnología que impulsa tu negocio
          </p>

          <h2 className="mt-2.5 text-3xl font-semibold leading-tight tracking-[-0.045em] sm:text-4xl lg:text-[2.75rem]">

            Diseñado para hoy.{" "}

            <span className="bg-gradient-to-r from-sky-400 to-[#00d5d0] bg-clip-text text-transparent">
              Preparado para crecer.
            </span>

          </h2>

          <p className="mx-auto mt-3 max-w-2xl text-sm leading-relaxed text-slate-400 sm:text-base">
            Tecnología y flexibilidad en una plataforma
            que se adapta a tu forma de trabajar.
          </p>

        </div>

        {/* Diferenciales tecnológicos */}
        <div className="grid grid-cols-1 items-stretch gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">

          {principles.map(({ icon: Icon, title, description }) => (
            <article
              key={title}
              className="flex min-w-0 items-start gap-3 rounded-xl border border-white/[0.08] bg-[#0b1927] p-4 transition-colors duration-200 hover:border-[#00d5d0]/25 hover:bg-[#0d2030] sm:p-5"
            >

              <div className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-[#00d5d0]/15 bg-[#00d5d0]/10">

                <Icon
                  aria-hidden="true"
                  className="size-5 text-[#00d5d0]"
                  strokeWidth={1.7}
                />

              </div>

              <div className="min-w-0">

                <h3 className="text-base font-semibold leading-snug tracking-tight text-white">
                  {title}
                </h3>

                <p className="mt-1.5 text-sm leading-relaxed text-slate-400">
                  {description}
                </p>

              </div>

            </article>
          ))}

        </div>

        {/* Cierre comercial compacto */}
        <div className="mt-4 flex flex-col items-start gap-4 rounded-2xl border border-[#00d5d0]/15 bg-gradient-to-br from-[#0d2430] to-[#0b1927] p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between">

          <div className="min-w-0">

            <h3 className="text-lg font-semibold tracking-tight text-white sm:text-xl">
              Vos enfocate en tus alumnos.
            </h3>

            <p className="mt-1 text-sm font-medium text-[#00d5d0]">
              Kivra conecta tu gestión.
            </p>

          </div>

          <Link
            href="#contacto"
            className="inline-flex min-h-11 w-full shrink-0 items-center justify-center gap-2 rounded-xl border border-[#00d5d0]/25 bg-[#00d5d0]/10 px-5 text-sm font-semibold text-[#00d5d0] transition-colors hover:bg-[#00d5d0]/20 sm:w-auto"
          >
            Conocé más

            <ArrowRight
              aria-hidden="true"
              className="size-4 shrink-0"
            />

          </Link>

        </div>

      </div>
    </section>
  )
}
