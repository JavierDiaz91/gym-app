import Link from "next/link"
import { ArrowRight, Users, SlidersHorizontal, Handshake } from "lucide-react"

const criteria = [
  { icon: Users, title: "Tamaño de tu actividad", text: "Cantidad de alumnos, entrenadores y personas que administran tu negocio." },
  { icon: SlidersHorizontal, title: "Funciones que necesitás", text: "Gestión de alumnos, membresías, cobros, entrenamiento y clases, según tu operación." },
  { icon: Handshake, title: "Implementación", text: "Conversamos sobre tu modalidad de trabajo y el acompañamiento que necesitás para comenzar." },
]

export function Pricing() {
  return (
    <section id="planes" className="scroll-mt-24 border-t border-landing-line/[0.06] bg-landing-section py-10 text-landing-ink sm:py-12 lg:py-16">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10">
        <div className="grid items-start gap-8 lg:grid-cols-[0.9fr_1.1fr] lg:gap-16">
          <div>
            <p className="mb-3 text-xs font-semibold uppercase tracking-widest text-landing-brand">Propuesta comercial</p>
            <h2 className="text-3xl font-semibold leading-tight tracking-[-0.045em] sm:text-4xl lg:text-5xl">
              Una propuesta <span className="text-landing-brand">según tu negocio.</span>
            </h2>
            <p className="mt-4 max-w-lg text-base leading-relaxed text-landing-muted">
              Contanos qué necesitás gestionar. Te mostramos Kivra y definimos el alcance y el presupuesto de acuerdo con tu actividad.
            </p>
            <Link href="#contacto" className="mt-6 inline-flex min-h-12 w-full items-center justify-center gap-3 rounded-xl bg-[#00d5d0] px-5 py-3 text-sm font-semibold text-[#071320] transition-colors hover:bg-[#2ae8e2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-landing-brand sm:w-auto">
              Solicitar propuesta comercial <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
            <p className="mt-3 text-sm text-landing-muted">Demostración sin compromiso de contratación.</p>
          </div>
          <div className="divide-y divide-landing-line/10 overflow-hidden rounded-2xl border border-landing-line/10 bg-landing-card">
            {criteria.map(({ icon: Icon, title, text }) => (
              <div key={title} className="flex items-start gap-4 p-5 sm:p-6">
                <div className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-[#00d5d0]/10 text-landing-brand">
                  <Icon aria-hidden="true" className="size-5" strokeWidth={1.7} />
                </div>
                <div>
                  <h3 className="font-semibold text-landing-ink">{title}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-landing-muted">{text}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
