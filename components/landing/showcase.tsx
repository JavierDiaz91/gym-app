
"use client"

import { useState } from "react"
import Link from "next/link"

import {
  LayoutDashboard,
  Dumbbell,
  Smartphone,
  CalendarDays,
  CheckCircle2,
  ArrowRight,
  Monitor,
  type LucideIcon,
} from "lucide-react"

import { ProductPreview } from "@/components/landing/product-preview"

import type {
  LandingImages,
  LandingMediaKey,
} from "@/lib/landing/media-config"

interface ShowcaseProps {
  images: LandingImages
}

interface Profile {
  id: string
  imageKey: LandingMediaKey
  label: string
  category: string
  icon: LucideIcon
  title: string
  description: string
  features: string[]
}

const profiles: Profile[] = [
  {
    id: "admin",
    imageKey: "dashboard",
    label: "Administrador",
    category: "GESTIÓN INTELIGENTE",
    icon: LayoutDashboard,
    title: "El control de tu negocio, en tus manos.",
    description:
      "Administrá tu negocio, conocé tus ingresos y simplificá las tareas de todos los días.",
    features: [
      "Dashboard con indicadores de gestión",
      "Administración de alumnos y membresías",
      "Control de cobros y asistencias",
      "Reportes financieros y operativos",
    ],
  },
  {
    id: "trainer",
    imageKey: "trainer",
    label: "Entrenador",
    category: "GESTIÓN DEPORTIVA",
    icon: Dumbbell,
    title: "Más tiempo para entrenar.",
    description:
      "Organizá tus alumnos y ofrecé una experiencia de entrenamiento personalizada.",
    features: [
      "Administración de alumnos vinculados",
      "Biblioteca personal de ejercicios",
      "Asignación de planes de entrenamiento",
      "Seguimiento del progreso deportivo",
    ],
  },
  {
    id: "planner",
    imageKey: "planner",
    label: "Planificador",
    category: "PLANIFICACIÓN PROFESIONAL",
    icon: CalendarDays,
    title: "Cada entrenamiento tiene un propósito.",
    description:
      "Diseñá programas deportivos adaptados a las necesidades de cada alumno.",
    features: [
      "Planificación por semanas y días",
      "Entrada en calor, fuerza y circuitos",
      "Ejercicios con imágenes",
      "Publicación y asignación de planes",
    ],
  },
  {
    id: "member",
    imageKey: "student",
    label: "Alumno",
    category: "EXPERIENCIA DEL ALUMNO",
    icon: Smartphone,
    title: "Tu entrenamiento, siempre con vos.",
    description:
      "Accedé a tus entrenamientos, membresías y actividades desde cualquier dispositivo.",
    features: [
      "Rutinas y entrenamientos asignados",
      "Consulta de membresías y vencimientos",
      "Reservas de clases",
      "Historial de pagos y actividad",
    ],
  },
]

export function Showcase({ images }: ShowcaseProps) {
  const [active, setActive] = useState("admin")

  const profile =
    profiles.find((item) => item.id === active) ??
    profiles[0]

  const Icon = profile.icon
  const image = images[profile.imageKey]

  return (
    <section
      id="perfiles"
      className="relative isolate scroll-mt-20 overflow-hidden border-t border-landing-line/[0.06] bg-landing-section py-9 text-landing-ink sm:py-12 lg:py-14"
    >

      {/* Iluminación ambiental */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 overflow-hidden"
      >
        <div className="absolute -left-40 top-1/3 size-[350px] rounded-full bg-blue-600/[0.025] dark:bg-blue-600/[0.07] blur-[130px]" />

        <div className="absolute -right-40 bottom-0 size-[350px] rounded-full bg-[#00d5d0]/[0.025] dark:bg-[#00d5d0]/[0.07] blur-[130px]" />
      </div>

      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10">

        {/* Encabezado */}
        <div className="mx-auto mb-6 max-w-3xl text-center sm:mb-8">

          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-landing-brand">
            Conocé Kivra por dentro
          </p>

          <h2 className="mt-2.5 text-3xl font-semibold leading-tight tracking-[-0.045em] sm:text-4xl lg:text-[2.75rem]">

            Una plataforma.{" "}

            <span className="bg-gradient-to-r from-landing-gradient-blue to-landing-brand bg-clip-text text-transparent">
              Tu equipo conectado.
            </span>

          </h2>

          <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-landing-muted sm:text-base">

            Cada persona tiene su propio acceso, con las herramientas que necesita.

          </p>

        </div>

        {/* Selector de perfiles */}
        <div
          role="group"
          aria-label="Experiencias de Kivra"
          className="mx-auto mb-4 grid max-w-4xl grid-cols-2 gap-1.5 rounded-xl border border-landing-line/[0.08] bg-landing-card p-1.5 sm:mb-5 sm:grid-cols-4"
        >

          {profiles.map((item) => {
            const ProfileIcon = item.icon
            const isActive = active === item.id

            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={isActive}
                onClick={() => setActive(item.id)}
                className={`flex min-h-11 min-w-0 items-center justify-center gap-2 rounded-lg px-2 py-2 text-xs font-semibold transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-landing-brand sm:text-sm ${
                  isActive
                    ? "bg-[#00d5d0] text-[#071320]"
                    : "text-landing-muted hover:bg-landing-line/[0.05] hover:text-landing-ink"
                }`}
              >

                <ProfileIcon
                  aria-hidden="true"
                  className="size-4 shrink-0"
                />

                {item.label}

              </button>
            )
          })}

        </div>

        {/* Presentación del perfil seleccionado */}
        <div className="overflow-hidden rounded-2xl border border-landing-line/[0.08] bg-gradient-to-br from-landing-gradient-mid to-landing-gradient-end p-4 shadow-sm shadow-slate-900/5 dark:shadow-lg dark:shadow-black/15 sm:p-5 lg:p-6">

          <div
            key={profile.id}
            className="grid min-w-0 items-center gap-5 lg:grid-cols-[0.8fr_1.2fr] lg:gap-8"
          >

            {/* Información comercial */}
            <div className="min-w-0">

              <div className="flex items-center gap-3">

                <div className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-[#00d5d0]/15 bg-[#00d5d0]/10">

                  <Icon
                    aria-hidden="true"
                    className="size-5 text-landing-brand"
                    strokeWidth={1.7}
                  />

                </div>

                <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-landing-brand sm:text-xs">

                  {profile.category}

                </p>

              </div>

              <h3 className="mt-3 text-2xl font-semibold leading-tight tracking-[-0.04em] sm:text-3xl">

                {profile.title}

              </h3>

              <p className="mt-2.5 max-w-lg text-sm leading-relaxed text-landing-muted sm:text-base">

                {profile.description}

              </p>

              {/* Funcionalidades */}
              <ul className="mt-4 space-y-2.5">

                {profile.features.map((feature) => (
                  <li
                    key={feature}
                    className="flex items-start gap-2 text-sm leading-relaxed text-landing-copy"
                  >

                    <CheckCircle2
                      aria-hidden="true"
                      className="mt-0.5 size-4 shrink-0 text-landing-brand"
                    />

                    <span>{feature}</span>

                  </li>
                ))}

              </ul>

              {/* Acción comercial */}
              <Link
                href="#contacto"
                className="mt-5 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#00d5d0] px-5 text-sm font-semibold text-[#071320] transition-colors hover:bg-cyan-300 sm:w-auto"
              >

                Solicitar una demo

                <ArrowRight
                  aria-hidden="true"
                  className="size-4 shrink-0"
                />

              </Link>

            </div>

            {/* Captura del producto */}
            <div className={`relative min-w-0 ${profile.id === "member" ? "mx-auto w-full max-w-sm" : ""}`}>

              <ProductPreview
                src={image}
                title={profile.label}
                description={profile.title}
                variant={profile.id === "member" ? "mobile" : "desktop"}
                aspectRatio="natural"
                showHeader={true}
                showCaption={false}
                className="rounded-xl shadow-none"
              />

            </div>

          </div>

        </div>

        {/* Compatibilidad multidispositivo */}
        <div className="mt-4 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-landing-muted sm:text-sm">

          <span className="flex items-center gap-1.5">

            <Monitor
              aria-hidden="true"
              className="size-4 text-landing-brand"
            />

            Computadora

          </span>

          <span className="flex items-center gap-1.5">

            <Smartphone
              aria-hidden="true"
              className="size-4 text-landing-brand"
            />

            Celular y tablet

          </span>

          <span className="flex items-center gap-1.5">

            <CheckCircle2
              aria-hidden="true"
              className="size-4 text-landing-brand"
            />

            Sin instalaciones complicadas

          </span>

        </div>

      </div>

    </section>
  )
}
