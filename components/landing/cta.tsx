
import {
  MonitorPlay,
  CheckCircle2,
  MessageCircle,
} from "lucide-react"

import { ContactForm } from "./contact-form"

const benefits = [
  "Demostración personalizada del sistema",
  "Conocé los módulos según tu actividad",
  "Una propuesta según tu forma de trabajo",
  "Sin compromiso de contratación",
]

export function CTA() {
  return (
    <section
      id="contacto"
      className="relative isolate scroll-mt-24 overflow-hidden border-t border-landing-line/[0.06] bg-landing-section py-9 text-landing-ink sm:py-12 lg:py-14"
    >

      {/* Iluminación ambiental */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 overflow-hidden"
      >
        <div className="absolute -left-32 top-0 size-80 rounded-full bg-[#00d5d0]/[0.025] dark:bg-[#00d5d0]/[0.06] blur-[120px]" />

        <div className="absolute -right-32 bottom-0 size-80 rounded-full bg-blue-600/[0.025] dark:bg-blue-600/[0.08] blur-[120px]" />
      </div>

      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10">

        <div className="relative overflow-hidden rounded-2xl border border-[#00d5d0]/15 bg-gradient-to-br from-landing-highlight via-landing-gradient-mid to-landing-gradient-end p-4 shadow-sm shadow-slate-900/5 dark:shadow-lg dark:shadow-black/15 sm:p-6 lg:p-8">

          <div
            aria-hidden="true"
            className="pointer-events-none absolute -left-24 top-0 size-80 rounded-full bg-[#00d5d0]/[0.025] dark:bg-[#00d5d0]/[0.07] blur-[100px]"
          />

          <div className="relative grid min-w-0 items-center gap-6 lg:grid-cols-[0.9fr_1.1fr] lg:gap-8">

            {/* Información comercial */}
            <div className="min-w-0">

              <div className="mb-4 flex items-center gap-3">

                <div className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-[#00d5d0]/20 bg-[#00d5d0]/10">

                  <MessageCircle
                    aria-hidden="true"
                    className="size-5 text-landing-brand"
                    strokeWidth={1.7}
                  />

                </div>

                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-landing-brand">
                  Hablemos de tu proyecto
                </p>

              </div>

              <h2 className="text-3xl font-semibold leading-tight tracking-[-0.045em] sm:text-4xl lg:text-[2.75rem]">

                Hagamos crecer tu negocio

                <span className="block bg-gradient-to-r from-landing-gradient-blue to-landing-brand bg-clip-text text-transparent">
                  con Kivra.
                </span>

              </h2>

              <p className="mt-3 max-w-xl text-sm leading-relaxed text-landing-muted sm:text-base">
                Descubrí cómo Kivra puede ayudarte a
                simplificar tu gestión, conectar a tu equipo
                y mejorar la experiencia de tus alumnos.
              </p>

              {/* Beneficios de la demostración */}
              <ul className="mt-5 space-y-2.5">

                {benefits.map((item) => (
                  <li
                    key={item}
                    className="flex items-start gap-2.5"
                  >

                    <CheckCircle2
                      aria-hidden="true"
                      className="mt-0.5 size-4 shrink-0 text-landing-brand"
                      strokeWidth={1.7}
                    />

                    <span className="text-sm leading-relaxed text-landing-copy">
                      {item}
                    </span>

                  </li>
                ))}

              </ul>

              {/* Demostración */}
              <div className="mt-5 rounded-xl border border-landing-line/[0.08] bg-landing-surface/50 p-4">

                <div className="flex items-start gap-3">

                  <div className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-[#00d5d0]/15 bg-[#00d5d0]/10">

                    <MonitorPlay
                      aria-hidden="true"
                      className="size-5 text-landing-brand"
                      strokeWidth={1.7}
                    />

                  </div>

                  <div className="min-w-0">

                    <h3 className="text-sm font-semibold text-landing-ink sm:text-base">
                      Conocé Kivra en acción
                    </h3>

                    <p className="mt-1.5 text-sm leading-relaxed text-landing-muted">
                      Te mostramos cómo funciona la plataforma
                      y resolvemos tus consultas.
                    </p>

                  </div>

                </div>

              </div>

            </div>

            {/* Formulario comercial */}
            <div className="min-w-0 rounded-xl border border-landing-line/[0.08] bg-landing-surface/80 p-4 shadow-sm shadow-slate-900/5 dark:shadow-lg dark:shadow-black/10 sm:p-6">

              <div className="mb-4 border-b border-landing-line/[0.08] pb-3">

                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-landing-brand">
                  Contacto comercial
                </p>

                <h3 className="mt-2 text-2xl font-semibold tracking-[-0.03em] text-landing-ink sm:text-3xl">
                  Solicitá una demo
                </h3>

                <p className="mt-2 text-sm leading-relaxed text-landing-muted">
                  Completá tus datos y nos pondremos en
                  contacto con vos para conocer tu actividad.
                </p>

              </div>

              <ContactForm />

            </div>

          </div>

        </div>

      </div>

    </section>
  )
}
