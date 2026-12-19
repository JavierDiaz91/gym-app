import { ChevronDown } from "lucide-react"

const questions = [
  { question: "¿Para quién está pensada Kivra?", answer: "Kivra está diseñada para gimnasios y centros de entrenamiento. Si sos entrenador independiente, tenés un centro de entrenamiento funcional o un estudio fitness, podemos evaluar una configuración según tu actividad." },
  { question: "¿Necesito instalar algún programa?", answer: "No. Kivra funciona desde el navegador con conexión a internet, tanto en computadora como en tablet o celular." },
  { question: "¿Puedo elegir los módulos que necesito?", answer: "Sí, la plataforma permite configurar módulos y accesos según cada gimnasio. Durante la demo definimos qué funcionalidades corresponden a tu operación." },
  { question: "¿Cómo funcionan los cobros con Mercado Pago?", answer: "El gimnasio puede vincular su cuenta de Mercado Pago para gestionar cobros con Checkout Pro. La plataforma registra la confirmación de los pagos integrados." },
  { question: "¿Mis alumnos y entrenadores tienen su propio acceso?", answer: "Sí. Kivra cuenta con perfiles diferenciados para que administradores, entrenadores y alumnos accedan a las funciones correspondientes a su rol y a los módulos habilitados." },
  { question: "¿Dónde se guarda la información de mi negocio?", answer: "La información se almacena en una base de datos en la nube. Kivra utiliza permisos por rol y separa los datos y operaciones entre gimnasios." },
  { question: "¿Cuánto cuesta y cómo empiezo?", answer: "Solicitá una demostración sin compromiso. Evaluamos la cantidad de alumnos, el equipo y los módulos que necesitás para preparar una propuesta comercial." },
]

export function FAQ() {
  return (
    <section id="preguntas" className="scroll-mt-24 border-t border-landing-line/[0.06] bg-landing-surface py-10 text-landing-ink sm:py-12 lg:py-16">
      <div className="mx-auto grid max-w-[1440px] gap-6 px-4 sm:px-6 lg:grid-cols-[0.75fr_1.25fr] lg:gap-14 lg:px-10">
        <div>
          <h2 className="text-3xl font-semibold leading-tight tracking-[-0.045em] sm:text-4xl">Preguntas <span className="text-landing-brand">frecuentes.</span></h2>
          <p className="mt-3 max-w-md text-sm leading-relaxed text-landing-muted sm:text-base">Lo que necesitás saber antes de elegir Kivra.</p>
        </div>
        <div className="divide-y divide-landing-line/10 rounded-2xl border border-landing-line/10 bg-landing-card">
          {questions.map(({ question, answer }) => (
            <details key={question} className="group px-4 sm:px-5">
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-4 text-sm font-semibold text-landing-copy-strong hover:text-landing-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-landing-brand [&::-webkit-details-marker]:hidden sm:text-base">
                {question}
                <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-landing-brand transition-transform group-open:rotate-180" />
              </summary>
              <p className="pb-4 pr-5 text-sm leading-relaxed text-landing-muted">{answer}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  )
}
