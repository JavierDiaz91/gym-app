
import Link from "next/link"

import {
  ArrowRight,
  ArrowDown,
  ShieldCheck,
  Smartphone,
  Cloud,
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

export function Hero({ images }: HeroProps) {
  return (
    <section
      id="producto"
      className="relative isolate scroll-mt-20 overflow-hidden bg-[#f9fbfd] dark:bg-landing-surface pt-18 text-landing-ink"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 overflow-hidden"
      >
        <div className="absolute left-1/3 top-0 h-[420px] w-[min(800px,100vw)] rounded-full bg-cyan-500/[0.025] dark:bg-cyan-500/[0.07] blur-[130px]" />

        <div className="absolute -left-40 top-20 size-[400px] rounded-full bg-blue-600/[0.025] dark:bg-blue-600/10 blur-[130px]" />

        <div className="absolute -right-40 bottom-0 size-[400px] rounded-full bg-[#00d5d0]/[0.025] dark:bg-[#00d5d0]/10 blur-[130px]" />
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

              <span className="min-w-0 text-[10px] font-semibold uppercase tracking-[0.12em] text-landing-badge-ink sm:text-xs">
                Software para gestión y entrenamiento
              </span>

            </div>

            <h1 className="text-balance text-[clamp(2rem,3.1vw,3.45rem)] font-semibold leading-[1.08] tracking-[-0.045em]">

              Gestión inteligente

              <span className="block text-balance bg-gradient-to-r from-landing-gradient-blue via-landing-gradient-cyan to-landing-brand bg-clip-text text-transparent">
                para&nbsp;gimnasios y centros de entrenamiento.
              </span>

            </h1>

            <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-landing-copy sm:text-lg lg:mx-0">

              Gestioná alumnos, membresías, entrenamientos, reservas y cobros desde una sola plataforma.

            </p>

            <p className="mt-2 text-sm leading-relaxed text-landing-muted">

              Para gimnasios, entrenadores personales, centros de entrenamiento funcional y estudios fitness.

            </p>

            {/* Acciones */}
            <div className="mt-6 flex min-w-0 flex-col justify-center gap-3 sm:flex-row sm:flex-wrap lg:justify-start">

              <Button
                size="lg"
                className="h-12 w-full rounded-xl bg-[#00d5d0] px-5 font-semibold text-[#071320] shadow-none dark:shadow-[0_0_25px_rgba(0,213,208,0.12)] hover:bg-[#2ae8e2] sm:w-auto"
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
                className="h-12 w-full rounded-xl border-landing-line/15 bg-landing-line/[0.035] px-5 text-landing-ink hover:bg-landing-line/10 hover:text-landing-ink sm:w-auto"
                asChild
              >
                <Link href="#soluciones">
                  Encontrá tu solución

                  <ArrowDown
                    aria-hidden="true"
                    className="ml-1 size-4 shrink-0 text-landing-brand"
                  />
                </Link>
              </Button>

            </div>

            {/* Beneficios responsive */}
            <ul className="mx-auto mt-4 flex w-full min-w-0 max-w-full flex-wrap items-center justify-center gap-x-3 gap-y-2 sm:gap-x-4 lg:mx-0 lg:justify-start">

              {benefits.map(({ icon: Icon, label }) => (
                <li
                  key={label}
                  className="inline-flex max-w-full shrink-0 items-center gap-1.5 rounded-full border border-landing-line/[0.06] bg-landing-line/[0.025] px-2.5 py-1.5 text-[11px] leading-tight text-landing-muted sm:text-xs"
                >
                  <Icon
                    aria-hidden="true"
                    className="size-3.5 shrink-0 text-landing-brand"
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
              className="pointer-events-none absolute -inset-5 rounded-full bg-[#00d5d0]/[0.015] dark:bg-[#00d5d0]/10 blur-[80px]"
            />

            <div className="relative rounded-2xl border border-[#00d5d0]/20 bg-landing-line/[0.025] p-1.5 shadow-[0_8px_24px_rgba(18,43,60,0.08)] dark:shadow-[0_20px_70px_rgba(0,0,0,0.35)] sm:p-2">

              <ProductPreview
                src={images.dashboard}
                title="Panel de gestión"
                description="Gestioná tu operación con información centralizada."
                variant="desktop"
                aspectRatio="natural"
                priority
                className="rounded-xl shadow-none dark:shadow-lg dark:shadow-black/15"
              />

            </div>

          </div>

        </div>


      </div>

      <div className="h-px bg-gradient-to-r from-transparent via-[#00d5d0]/25 to-transparent" />

    </section>
  )
}
