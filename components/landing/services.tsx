
import Link from "next/link"
import {
  ArrowRight,
  Users,
  CreditCard,
  BarChart3,
  QrCode,
  Dumbbell,
  CalendarDays,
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
      "Conocé el rendimiento de tu negocio y tomá decisiones con información real.",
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
      "Agilizá el ingreso y consultá el historial de asistencias.",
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

function FeatureList({ feature }: { feature: Feature }) {
  const Icon = feature.icon
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-[#00d5d0]/20 bg-[#00d5d0]/10 text-landing-brand">
          <Icon aria-hidden="true" className="size-5" strokeWidth={1.7} />
        </div>
        <h3 className="text-xl font-semibold tracking-tight text-landing-ink">{feature.title}</h3>
      </div>
      <p className="mt-3 text-sm leading-relaxed text-landing-muted">{feature.description}</p>
      <ul className="mt-4 space-y-2">
        {feature.benefits.map((benefit) => (
          <li key={benefit} className="flex items-start gap-2 text-sm text-landing-copy">
            <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-landing-brand" />
            {benefit}
          </li>
        ))}
      </ul>
    </div>
  )
}

export function Services({ images }: ServicesProps) {
  const highlights: { key: LandingMediaKey; anchor: string }[] = [
    { key: "members", anchor: "gestion" },
    { key: "planner", anchor: "entrenamiento" },
    { key: "classes", anchor: "clases" },
  ]
  const supporting = features.filter((feature) => !highlights.some((item) => item.key === feature.key))

  return (
    <section id="modulos" className="scroll-mt-24 bg-landing-surface py-10 text-landing-ink sm:py-12 lg:py-16">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10">
        <div className="mx-auto mb-8 max-w-3xl text-center">
          <h2 className="text-3xl font-semibold leading-tight tracking-[-0.045em] sm:text-4xl lg:text-5xl">
            Menos tareas administrativas. <span className="block text-landing-brand">Más tiempo para entrenar.</span>
          </h2>
          <p className="mt-4 text-sm leading-relaxed text-landing-muted sm:text-base">
            Conocé las herramientas reales de Kivra, desde la gestión de alumnos hasta las rutinas y reservas.
          </p>
        </div>
        <div className="space-y-4 lg:space-y-5">
          {highlights.map(({ key, anchor }, index) => {
            const feature = features.find((item) => item.key === key)
            if (!feature) return null
            const image = images[key]
            const reverse = index % 2 === 1
            return (
              <article id={anchor} key={key} className={`grid min-w-0 scroll-mt-24 items-center gap-5 rounded-2xl border border-landing-line/[0.08] bg-landing-card p-5 sm:p-6 lg:gap-8 lg:p-7 ${image ? (reverse ? "lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.75fr)]" : "lg:grid-cols-[minmax(0,0.75fr)_minmax(0,1.25fr)]") : "lg:grid-cols-[minmax(0,1fr)_auto]"}`}>
                <div className={image && reverse ? "lg:order-2" : ""}>
                  <FeatureList feature={feature} />
                  {!image && <p className="mt-3 text-sm text-landing-muted">Conocé el funcionamiento del módulo durante una demostración.</p>}
                </div>
                {image ? (
                  <div className={`min-w-0 ${reverse ? "lg:order-1" : ""}`}>
                    <ProductPreview src={image} title={feature.title} description={feature.description} variant="desktop" aspectRatio="video" showHeader={false} className="shadow-none" />
                  </div>
                ) : (
                  <Link href="#contacto" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#00d5d0]/25 px-4 py-2 text-sm font-semibold text-landing-brand hover:bg-[#00d5d0]/10">
                    Ver en una demo <ArrowRight aria-hidden="true" className="size-4" />
                  </Link>
                )}
              </article>
            )
          })}
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:mt-5 lg:grid-cols-3">
          {supporting.map((feature) => (
            <article key={feature.key} className="flex min-w-0 flex-col gap-5 rounded-xl border border-landing-line/[0.08] bg-landing-card p-5">
              <FeatureList feature={feature} />
              {images[feature.key] && (
                <div className="mt-auto">
                  <ProductPreview src={images[feature.key]} title={feature.title} description={feature.description} aspectRatio="video" showHeader={false} className="shadow-none" />
                </div>
              )}
            </article>
          ))}
        </div>
        <div className="mt-7 flex justify-center">
          <Link href="#perfiles" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-landing-line/10 px-5 text-sm font-semibold text-landing-brand hover:bg-landing-line/5">
            Ver la experiencia de cada usuario <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        </div>
      </div>
    </section>
  )
}
