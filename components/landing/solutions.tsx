import Image from "next/image"
import Link from "next/link"
import { ArrowRight, Building2, Dumbbell, CalendarDays, CheckCircle2 } from "lucide-react"

const solutions = [
  {
    icon: Building2,
    name: "Gimnasios",
    photo: "/landing/audiences/gimnasios.webp",
    photoAlt: "Sala de musculación con equipamiento y personas entrenando",
    goal: "Todo el control de tu gimnasio.",
    description: "Organizá tus socios, cobros y equipo de trabajo desde un solo lugar.",
    features: ["Alumnos, membresías y cobros", "Asistencias mediante QR", "Entrenadores y planes deportivos"],
    action: "Conocé la gestión",
    href: "#gestion",
  },
  {
    icon: Dumbbell,
    name: "Entrenadores personales",
    photo: "/landing/audiences/entrenadores.webp",
    photoAlt: "Entrenador acompañando a un alumno durante una sesión",
    goal: "Más tiempo para tus alumnos.",
    description: "Administrá tus alumnos, planificá entrenamientos y consultá sus registros de actividad.",
    features: ["Planificación por semanas y días", "Biblioteca de ejercicios", "Seguimiento del progreso"],
    action: "Consultá por tu actividad",
    href: "#contacto",
    note: "Consultá por una configuración para tu actividad independiente.",
  },
  {
    icon: CalendarDays,
    name: "Centros y estudios de entrenamiento",
    photo: "/landing/audiences/centros.webp",
    photoAlt: "Grupo realizando una clase de entrenamiento funcional",
    goal: "Coordiná tus actividades y clases.",
    description: "Organizá horarios, reservas y cupos para entrenamiento funcional y actividades grupales.",
    features: ["Clases y horarios", "Reservas y cupos", "Registro de asistencias"],
    action: "Consultá por tu estudio",
    href: "#contacto",
    note: "Consultá por una configuración para tu centro o estudio.",
  },
]

export function Solutions() {
  return (
    <section id="soluciones" className="scroll-mt-24 border-t border-landing-line/[0.06] bg-landing-section-alt py-10 text-landing-ink sm:py-12 lg:py-16">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10">
        <div className="mb-7 max-w-3xl">
          <h2 className="max-w-2xl text-3xl font-semibold leading-tight tracking-[-0.045em] sm:text-4xl lg:text-5xl">
            Una plataforma, <span className="text-landing-brand">diferentes formas de entrenar.</span>
          </h2>
          <p className="mt-3 max-w-xl text-sm leading-relaxed text-landing-muted sm:text-base">
            Encontrá las herramientas que se adaptan a tu actividad.
          </p>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {solutions.map(({ icon: Icon, name, photo, photoAlt, goal, description, features, action, href, note }) => (
            <article key={name} className="flex min-w-0 flex-col rounded-2xl border border-landing-line/10 bg-landing-solution p-5 transition-colors hover:border-[#00d5d0]/40 sm:p-6">
              <div className="relative mb-5 aspect-video overflow-hidden rounded-xl border border-landing-line/[0.08] bg-landing-surface">
                <Image
                  src={photo}
                  alt={photoAlt}
                  fill
                  sizes="(min-width: 1440px) 400px, (min-width: 768px) 30vw, 88vw"
                  unoptimized
                  className="object-cover"
                />
              </div>
              <div className="mb-4 flex size-12 items-center justify-center rounded-xl border border-[#00d5d0]/20 bg-[#00d5d0]/10 text-landing-brand">
                <Icon aria-hidden="true" className="size-6" strokeWidth={1.7} />
              </div>
              <h3 className="text-xl font-semibold tracking-tight lg:text-2xl">{name}</h3>
              <p className="mt-2 font-medium text-landing-copy-strong">{goal}</p>
              <p className="mt-2 text-sm leading-relaxed text-landing-muted">{description}</p>
              <ul className="mt-4 space-y-2 border-t border-landing-line/10 pt-4">
                {features.map((feature) => (
                  <li key={feature} className="flex items-start gap-2 text-sm text-landing-copy">
                    <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-landing-brand" />
                    {feature}
                  </li>
                ))}
              </ul>
              <div className="mt-auto pt-4">
                {note && <p className="mb-3 text-xs leading-relaxed text-landing-muted">{note}</p>}
                <Link href={href} className="inline-flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border border-[#00d5d0]/25 px-3 py-2 text-sm font-semibold text-landing-brand transition-colors hover:bg-[#00d5d0]/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-landing-brand">
                  {action}<ArrowRight aria-hidden="true" className="size-4 shrink-0" />
                </Link>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}
