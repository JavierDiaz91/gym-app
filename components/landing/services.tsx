
import Link from "next/link"

import {
  Users,
  CreditCard,
  BarChart3,
  QrCode,
  Dumbbell,
  CalendarDays,
  SlidersHorizontal,
  ArrowRight,
  CheckCircle2,
  type LucideIcon,
} from "lucide-react"

import { ProductPreview } from "@/components/landing/product-preview"

import type {
  LandingImages,
  LandingMediaKey,
} from "@/lib/landing/media-config"

interface ServicesProps {
  images: LandingImages
}

interface Feature {
  key: LandingMediaKey
  icon: LucideIcon
  title: string
  description: string
  benefits: string[]
}

const features: Feature[] = [
  {
    key: "members",
    icon: Users,
    title: "Gestión de alumnos",
    description:
      "Centralizá la información de tus alumnos y simplificá la administración diaria.",
    benefits: [
      "Fichas individuales",
      "Estado de membresías",
      "Historial de actividad",
    ],
  },
  {
    key: "reports",
    icon: BarChart3,
    title: "Ingresos y reportes",
    description:
      "Conocé el rendimiento de tu gimnasio y tomá decisiones con información real.",
    benefits: [
      "Indicadores de gestión",
      "Reportes financieros",
      "Seguimiento de ingresos",
    ],
  },
  {
    key: "memberships",
    icon: CreditCard,
    title: "Membresías y pagos",
    description:
      "Administrá planes, renovaciones, vencimientos y cobranzas desde un mismo lugar.",
    benefits: [
      "Integración con Mercado Pago",
      "Control de vencimientos",
      "Historial de pagos",
    ],
  },
  {
    key: "planner",
    icon: Dumbbell,
    title: "Planificación deportiva",
    description:
      "Potenciá a tus entrenadores con herramientas de planificación y seguimiento.",
    benefits: [
      "Planificación por semanas",
      "Rutinas personalizadas",
      "Seguimiento deportivo",
    ],
  },
  {
    key: "attendance",
    icon: QrCode,
    title: "Asistencias y QR",
    description:
      "Agilizá el ingreso al gimnasio y mantené un registro de cada asistencia.",
    benefits: [
      "Registro de asistencias",
      "Acceso mediante QR",
      "Historial de ingresos",
    ],
  },
  {
    key: "classes",
    icon: CalendarDays,
    title: "Clases y reservas",
    description:
      "Organizá tus actividades grupales, horarios, entrenadores y reservas.",
    benefits: [
      "Calendario de actividades",
      "Control de cupos",
      "Reservas de alumnos",
    ],
  },
]

function FeatureCard({
  feature,
  image,
}: {
  feature: Feature
  image: string | null
}) {
  const Icon = feature.icon

  return (
    <article className="group relative flex h-full min-w-0 flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0b1927] transition-colors duration-200 hover:border-[#00d5d0]/30">

      {/* Iluminación ambiental */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-20 -top-20 size-48 rounded-full bg-[#00d5d0]/5 blur-[70px]"
      />

      {/* Encabezado del módulo */}
      <div className="relative p-3.5 pb-3 sm:p-4 sm:pb-3">

        <div className="flex min-w-0 items-center gap-3 sm:min-h-12">

          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-[#00d5d0]/15 bg-[#00d5d0]/10">

            <Icon
              aria-hidden="true"
              className="size-5 text-[#00d5d0]"
              strokeWidth={1.7}
            />

          </div>

          <h3 className="min-w-0 text-base font-semibold leading-tight tracking-tight text-white sm:text-lg">
            {feature.title}
          </h3>

        </div>

      </div>

      {/* Captura del producto */}
      <div className="relative min-w-0 px-3 sm:px-4">

        {image ? (
          <ProductPreview
            src={image}
            title={feature.title}
            description={feature.description}
            variant="desktop"
            aspectRatio="video"
            showHeader={false}
            showCaption={false}
            className="rounded-lg shadow-none"
          />
        ) : (
          <div className="relative flex aspect-video flex-col items-center justify-center gap-2 overflow-hidden rounded-lg border border-[#00d5d0]/10 bg-gradient-to-br from-[#102a37] via-[#0b1927] to-[#080f19] p-3 text-center">

            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(0,213,208,0.08),transparent_70%)]"
            />

            <div className="relative flex size-11 shrink-0 items-center justify-center rounded-xl border border-[#00d5d0]/20 bg-[#00d5d0]/10 sm:size-12">

              <Icon
                aria-hidden="true"
                className="size-6 text-[#00d5d0]"
                strokeWidth={1.5}
              />

            </div>

            <p className="relative text-sm font-semibold text-slate-200">
              {feature.title}
            </p>

            <p className="relative text-xs leading-relaxed text-slate-400">
              Organización y gestión centralizada
            </p>

          </div>
        )}

      </div>

      {/* Información comercial */}
      <div className="relative flex flex-1 flex-col p-3.5 sm:p-4">

        <p className="text-sm leading-relaxed text-slate-400">
          {feature.description}
        </p>

        <ul className="mt-auto space-y-1.5 pt-3">

          {feature.benefits.map((benefit) => (
            <li
              key={benefit}
              className="flex items-start gap-2 text-sm leading-5 text-slate-300"
            >

              <CheckCircle2
                aria-hidden="true"
                className="mt-0.5 size-3.5 shrink-0 text-[#00d5d0]"
              />

              <span className="min-w-0">
                {benefit}
              </span>

            </li>
          ))}

        </ul>

      </div>

    </article>
  )
}

export function Services({ images }: ServicesProps) {
  return (
    <section
      id="modulos"
      className="relative scroll-mt-20 overflow-hidden bg-[#071320] py-9 text-white sm:py-12 lg:py-14"
    >

      <div className="mx-auto w-full max-w-[1440px] px-4 sm:px-6 lg:px-10">

        {/* Encabezado */}
        <div className="mx-auto mb-6 max-w-3xl text-center sm:mb-8">

          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#00d5d0]">
            Todo lo que necesitás
          </p>

          <h2 className="mt-2.5 text-3xl font-semibold leading-tight tracking-[-0.045em] sm:text-4xl lg:text-[2.75rem]">

            Una plataforma.{" "}

            <span className="bg-gradient-to-r from-sky-400 to-[#00d5d0] bg-clip-text text-transparent">
              Múltiples posibilidades.
            </span>

          </h2>

          <p className="mx-auto mt-3 max-w-2xl text-sm leading-relaxed text-slate-400 sm:text-base">

            Desde la administración de tu gimnasio hasta
            el entrenamiento de cada alumno.
            Todo conectado en un mismo lugar.

          </p>

        </div>

        {/* Grilla uniforme y responsive */}
        <div className="grid min-w-0 grid-cols-1 items-stretch gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">

          {features.map((feature) => (
            <FeatureCard
              key={feature.key}
              feature={feature}
              image={images[feature.key]}
            />
          ))}

        </div>

        {/* Personalización de módulos */}
        <div className="relative mt-4 flex min-w-0 flex-col gap-3 overflow-hidden rounded-2xl border border-[#00d5d0]/15 bg-gradient-to-br from-[#0d2430] to-[#0b1927] p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between">

          <div className="flex min-w-0 items-center gap-3">

            <div className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-[#00d5d0]/20 bg-[#00d5d0]/10">

              <SlidersHorizontal
                aria-hidden="true"
                className="size-5 text-[#00d5d0]"
              />

            </div>

            <div className="min-w-0">

              <h3 className="text-base font-semibold tracking-tight text-white sm:text-lg">
                Kivra se adapta a tu gimnasio.
              </h3>

              <p className="mt-1 text-sm leading-relaxed text-slate-400">

                Una plataforma modular que acompaña
                el crecimiento de tu negocio.

              </p>

            </div>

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
