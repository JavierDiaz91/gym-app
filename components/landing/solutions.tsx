import Link from "next/link"
import { ArrowRight, Building2, Dumbbell, CalendarDays, CheckCircle2 } from "lucide-react"

const solutions = [
  {
    icon: Building2,
    name: "Gimnasios",
    goal: "Gestioná tu gimnasio desde un solo lugar.",
    description: "Centralizá la gestión diaria y conectá a tu equipo con tus alumnos.",
    features: ["Alumnos, membresías y cobros", "Asistencias mediante QR", "Entrenadores y planes deportivos"],
    action: "Conocé la gestión",
    href: "#gestion",
  },
  {
    icon: Dumbbell,
    name: "Entrenadores personales",
    goal: "Dedicá más tiempo a tus alumnos.",
    description: "Organizá tu planificación deportiva y seguí el avance de cada alumno.",
    features: ["Planificación por semanas y días", "Biblioteca de ejercicios", "Seguimiento del progreso"],
    action: "Consultá por tu actividad",
    href: "#contacto",
    note: "Consultá por una configuración para tu actividad independiente.",
  },
  {
    icon: CalendarDays,
    name: "Estudios de entrenamiento",
    goal: "Organizá tus actividades grupales.",
    description: "Organizá horarios, reservas y cupos para tus actividades.",
    features: ["Clases y horarios", "Reservas y cupos", "Registro de asistencias"],
    action: "Consultá por tu estudio",
    href: "#contacto",
    note: "Consultá por una configuración para tu estudio.",
  },
]

export function Solutions() {
  return (
    <section id="soluciones" className="scroll-mt-24 border-t border-white/[0.06] bg-[#0a1825] py-10 text-white sm:py-12 lg:py-16">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10">
        <div className="mb-7 max-w-3xl">
          <h2 className="max-w-2xl text-3xl font-semibold leading-tight tracking-[-0.045em] sm:text-4xl lg:text-5xl">
            Una plataforma, <span className="text-[#00d5d0]">distintas formas de trabajar.</span>
          </h2>
          <p className="mt-3 max-w-xl text-sm leading-relaxed text-slate-400 sm:text-base">
            Elegí tu actividad y descubrí cómo Kivra puede ayudarte a organizarla.
          </p>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {solutions.map(({ icon: Icon, name, goal, description, features, action, href, note }) => (
            <article key={name} className="flex min-w-0 flex-col rounded-2xl border border-white/10 bg-[#0c1d2a] p-5 transition-colors hover:border-[#00d5d0]/40 sm:p-6">
              <div className="mb-4 flex size-12 items-center justify-center rounded-xl border border-[#00d5d0]/20 bg-[#00d5d0]/10 text-[#00d5d0]">
                <Icon aria-hidden="true" className="size-6" strokeWidth={1.7} />
              </div>
              <h3 className="text-xl font-semibold tracking-tight lg:text-2xl">{name}</h3>
              <p className="mt-2 font-medium text-slate-200">{goal}</p>
              <p className="mt-2 text-sm leading-relaxed text-slate-400">{description}</p>
              <ul className="mt-4 space-y-2 border-t border-white/10 pt-4">
                {features.map((feature) => (
                  <li key={feature} className="flex items-start gap-2 text-sm text-slate-300">
                    <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-[#00d5d0]" />
                    {feature}
                  </li>
                ))}
              </ul>
              <div className="mt-auto pt-4">
                {note && <p className="mb-3 text-xs leading-relaxed text-slate-400">{note}</p>}
                <Link href={href} className="inline-flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border border-[#00d5d0]/25 px-3 py-2 text-sm font-semibold text-[#00d5d0] transition-colors hover:bg-[#00d5d0]/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00d5d0]">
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
