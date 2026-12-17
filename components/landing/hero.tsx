
import Link from "next/link"

import {
  ArrowRight,
  ArrowDown,
  ShieldCheck,
  Smartphone,
  Cloud,
  LayoutDashboard,
  Users,
  Dumbbell,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { ProductPreview } from "@/components/landing/product-preview"

import type { LandingImages } from "@/lib/landing/media-config"

interface HeroProps {
  images: LandingImages
}

const benefits = [
  { icon: Cloud, label: "100% web" },
  { icon: Smartphone, label: "Multidispositivo" },
  { icon: ShieldCheck, label: "Accesos por rol" },
]

const ecosystem = [
  {
    icon: LayoutDashboard,
    title: "Administradores",
    description: "Controlá tu negocio",
  },
  {
    icon: Dumbbell,
    title: "Entrenadores",
    description: "Potenciá cada entrenamiento",
  },
  {
    icon: Users,
    title: "Alumnos",
    description: "Una experiencia conectada",
  },
]

export function Hero({ images }: HeroProps) {
  return (
    <section
      id="producto"
      className="relative isolate scroll-mt-20 overflow-hidden bg-[#071320] pt-18 text-white"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 overflow-hidden"
      >
        <div className="absolute left-1/3 top-0 h-[420px] w-[min(800px,100vw)] rounded-full bg-cyan-500/[0.07] blur-[130px]" />

        <div className="absolute -left-40 top-20 size-[400px] rounded-full bg-blue-600/10 blur-[130px]" />

        <div className="absolute -right-40 bottom-0 size-[400px] rounded-full bg-[#00d5d0]/10 blur-[130px]" />
      </div>

      <div className="mx-auto w-full max-w-[1440px] px-4 pb-8 pt-8 sm:px-6 sm:pt-10 lg:px-10 lg:pb-10 lg:pt-12">

        <div className="grid min-w-0 items-center gap-6 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:gap-10 xl:gap-14">

          {/* Presentación comercial */}
          <div className="min-w-0 text-center lg:text-left">

            <div className="mb-5 inline-flex max-w-full items-center justify-center gap-2 rounded-full border border-[#00d5d0]/20 bg-[#00d5d0]/5 px-3 py-1.5">

              <span
                aria-hidden="true"
                className="size-2 shrink-0 rounded-full bg-[#00d5d0] shadow-[0_0_12px_#00d5d0]"
              />

              <span className="min-w-0 text-[10px] font-semibold uppercase tracking-[0.12em] text-cyan-300 sm:text-xs">
                Gestión inteligente de gimnasios
              </span>

            </div>

            <h1 className="text-[clamp(2.25rem,4.2vw,4.5rem)] font-semibold leading-[1.06] tracking-[-0.055em]">

              Tu gimnasio.

              <span className="block bg-gradient-to-r from-sky-400 via-cyan-300 to-[#00d5d0] bg-clip-text text-transparent">
                Todo conectado.
              </span>

            </h1>

            <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-slate-300 sm:text-lg lg:mx-0">

              Gestioná tu negocio, potenciá a tus entrenadores
              y transformá la experiencia de tus alumnos.

            </p>

            <p className="mt-2 text-sm leading-relaxed text-slate-400">

              Toda tu operación en una única plataforma.

            </p>

            {/* Acciones */}
            <div className="mt-6 flex min-w-0 flex-col justify-center gap-3 sm:flex-row sm:flex-wrap lg:justify-start">

              <Button
                size="lg"
                className="h-12 w-full rounded-xl bg-[#00d5d0] px-5 font-semibold text-[#071320] shadow-[0_0_25px_rgba(0,213,208,0.12)] hover:bg-[#2ae8e2] sm:w-auto"
                asChild
              >
                <Link href="#contacto">
                  Solicitar una demo

                  <ArrowRight
                    aria-hidden="true"
                    className="ml-1 size-4 shrink-0"
                  />
                </Link>
              </Button>

              <Button
                size="lg"
                variant="outline"
                className="h-12 w-full rounded-xl border-white/15 bg-white/[0.035] px-5 text-white hover:bg-white/10 hover:text-white sm:w-auto"
                asChild
              >
                <Link href="#modulos">
                  Explorar Kivra

                  <ArrowDown
                    aria-hidden="true"
                    className="ml-1 size-4 shrink-0 text-[#00d5d0]"
                  />
                </Link>
              </Button>

            </div>

            {/* Beneficios responsive */}
            <ul className="mx-auto mt-4 flex w-full min-w-0 max-w-full flex-wrap items-center justify-center gap-x-3 gap-y-2 sm:gap-x-4 lg:mx-0 lg:justify-start">

              {benefits.map(({ icon: Icon, label }) => (
                <li
                  key={label}
                  className="inline-flex max-w-full shrink-0 items-center gap-1.5 rounded-full border border-white/[0.06] bg-white/[0.025] px-2.5 py-1.5 text-[11px] leading-tight text-slate-400 sm:text-xs"
                >
                  <Icon
                    aria-hidden="true"
                    className="size-3.5 shrink-0 text-[#00d5d0]"
                  />

                  <span>{label}</span>
                </li>
              ))}

            </ul>

          </div>

          {/* Dashboard principal */}
          <div className="relative w-full min-w-0">

            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-5 rounded-full bg-[#00d5d0]/10 blur-[80px]"
            />

            <div className="relative rounded-2xl border border-[#00d5d0]/20 bg-white/[0.025] p-1.5 shadow-[0_20px_70px_rgba(0,0,0,0.35)] sm:p-2">

              <ProductPreview
                src={images.dashboard}
                title="Dashboard Premium"
                description="Toda la gestión de tu gimnasio en un mismo lugar."
                variant="desktop"
                aspectRatio="natural"
                priority
                className="rounded-xl"
              />

            </div>

          </div>

        </div>

        {/* Ecosistema Kivra */}
        <div className="mt-6 grid grid-cols-1 gap-2.5 sm:grid-cols-3 sm:gap-3 lg:mt-8">

          {ecosystem.map(({ icon: Icon, title, description }) => (
            <div
              key={title}
              className="flex min-w-0 items-center gap-3 rounded-xl border border-white/[0.08] bg-white/[0.025] p-3 transition-colors hover:border-[#00d5d0]/25 hover:bg-[#00d5d0]/5 sm:p-4"
            >

              <div className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-[#00d5d0]/15 bg-[#00d5d0]/10">

                <Icon
                  aria-hidden="true"
                  className="size-5 text-[#00d5d0]"
                />

              </div>

              <div className="min-w-0">

                <h2 className="text-sm font-semibold text-white">
                  {title}
                </h2>

                <p className="mt-0.5 text-xs leading-relaxed text-slate-400 sm:text-sm">
                  {description}
                </p>

              </div>

            </div>
          ))}

        </div>

      </div>

      <div className="h-px bg-gradient-to-r from-transparent via-[#00d5d0]/25 to-transparent" />

    </section>
  )
}
