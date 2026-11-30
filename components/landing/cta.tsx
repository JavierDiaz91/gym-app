import {
  MonitorPlay,
  CheckCircle2,
} from "lucide-react";

import { ContactForm } from "./contact-form";

export function CTA() {
  return (
    <section
      id="contacto"
      className="scroll-mt-24 bg-[#071320] px-6 pt-8 pb-16 lg:pt-10 lg:pb-24"
    >
      <div className="mx-auto max-w-7xl">
        <div className="overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-[#102536] to-[#091725] p-6 sm:p-10 lg:p-14">

          <div className="grid items-start gap-12 lg:grid-cols-[0.85fr_1.15fr] lg:gap-16">

            {/* Información comercial */}
            <div className="lg:sticky lg:top-28">

              <span className="text-xs font-semibold uppercase tracking-[0.2em] text-[#00d5d0]">
                Hablemos de tu gimnasio
              </span>

              <h2 className="mt-5 text-4xl font-semibold leading-tight tracking-tight text-white sm:text-5xl">
                El próximo paso de tu gimnasio.
              </h2>

              <p className="mt-6 text-base leading-relaxed text-slate-400">
                Descubrí cómo Kivra puede ayudarte a
                simplificar la gestión de tu gimnasio,
                conectar a tu equipo y mejorar la
                experiencia de tus alumnos.
              </p>

              <div className="mt-8 space-y-4">
                {[
                  "Demostración personalizada del sistema",
                  "Conocé los módulos y funcionalidades",
                  "Una solución adaptada a tu gimnasio",
                  "Sin compromiso de contratación",
                ].map((item) => (
                  <div
                    key={item}
                    className="flex items-center gap-3"
                  >
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-[#00d5d0]" />

                    <span className="text-sm text-slate-300">
                      {item}
                    </span>
                  </div>
                ))}
              </div>

              <div className="mt-10 border-t border-white/10 pt-8">

                <div className="flex items-start gap-4">
                  <div className="rounded-xl bg-[#00d5d0]/10 p-3">
                    <MonitorPlay className="h-5 w-5 text-[#00d5d0]" />
                  </div>

                  <div>
                    <h3 className="font-medium text-white">
                      Conocé Kivra en acción
                    </h3>

                    <p className="mt-1 text-sm leading-relaxed text-slate-400">
                      Te mostramos cómo funciona la plataforma
                      y resolvemos tus consultas.
                    </p>
                  </div>
                </div>

              </div>
            </div>

            {/* Formulario comercial */}
            <div className="rounded-2xl border border-white/10 bg-[#071320]/70 p-5 sm:p-8">

              <h3 className="text-2xl font-semibold text-white">
                Solicitá una demostración
              </h3>

              <p className="mb-7 mt-2 text-sm leading-relaxed text-slate-400">
                Completá tus datos y nos pondremos en
                contacto con vos.
              </p>

              <ContactForm />

            </div>

          </div>
        </div>
      </div>
    </section>
  );
}