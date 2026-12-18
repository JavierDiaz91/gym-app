import type { Metadata } from "next"
import { LegalDraft } from "@/components/legal/legal-draft"
import { document } from "@/lib/legal/privacy-draft"
import { legalPreviewEnabled } from "@/lib/legal-preview"
import Link from "next/link"
import { ArrowLeft, ShieldCheck } from "lucide-react"

export const metadata: Metadata = {
  title: "Política de privacidad | Kivra",
  description:
    "Información sobre el tratamiento de datos personales en el formulario comercial de Kivra.",
  robots: {
    index: false,
    follow: false,
  },
}

const sections = [
  {
    title: "1. Datos que recopilamos",
    content:
      "A través de nuestro formulario de contacto podemos recopilar tu nombre y apellido, nombre del gimnasio, correo electrónico, teléfono, localidad y el mensaje que decidas enviarnos.",
  },
  {
    title: "2. Finalidad del tratamiento",
    content:
      "Utilizamos estos datos para responder consultas comerciales, coordinar demostraciones, brindar información sobre Kivra y conocer las necesidades de tu gimnasio.",
  },
  {
    title: "3. Protección de la información",
    content:
      "Aplicamos medidas técnicas y organizativas destinadas a proteger la información personal frente a accesos no autorizados, modificaciones, pérdidas o usos indebidos.",
  },
  {
    title: "4. Servicios de terceros",
    content:
      "Podemos utilizar proveedores tecnológicos de alojamiento, correo electrónico y seguridad para el funcionamiento de nuestra plataforma y la gestión de las consultas recibidas.",
  },
  {
    title: "5. Conservación de los datos",
    content:
      "Los datos personales se conservarán durante el tiempo necesario para gestionar la consulta y cumplir las obligaciones legales que correspondan.",
  },
  {
    title: "6. Derechos sobre tus datos",
    content:
      "Podés solicitar el acceso, rectificación, actualización o supresión de tus datos personales, conforme a la Ley 25.326 de Protección de los Datos Personales de la República Argentina.",
  },
  {
    title: "7. Alcance",
    content:
      "Esta política se aplica al formulario comercial del sitio web de Kivra. El tratamiento de los datos de alumnos, entrenadores y gimnasios dentro de la plataforma deberá contemplarse en las condiciones y políticas específicas del servicio.",
  },
]

export default function PrivacyPage() {
  if (legalPreviewEnabled()) return <LegalDraft document={document} />
  return (
    <main className="min-h-screen bg-[#071320] text-slate-300">
      <div className="mx-auto max-w-4xl px-6 py-12 sm:px-8 lg:py-20">

        <Link
          href="/"
          className="inline-flex items-center gap-2 text-sm font-medium text-[#00d5d0] transition hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Volver al inicio
        </Link>

        <header className="mb-12 mt-10 border-b border-white/10 pb-10">

          <div className="mb-6 flex items-center gap-3">
            <img
              src="/icon.svg"
              alt="Kivra"
              width={48}
              height={48}
            />

            <span className="text-2xl font-semibold text-white">
              kivra
            </span>
          </div>

          <div className="mb-4 inline-flex items-center gap-2 text-sm font-medium text-[#00d5d0]">
            <ShieldCheck className="h-5 w-5" />
            Privacidad y protección de datos
          </div>

          <h1 className="text-4xl font-bold tracking-tight text-white sm:text-5xl">
            Política de privacidad
          </h1>

          <p className="mt-5 max-w-2xl leading-7 text-slate-400">
            En Kivra respetamos tu privacidad y buscamos
            garantizar un tratamiento responsable y transparente
            de la información personal que nos proporcionás.
          </p>

        </header>

        <div className="space-y-9">

          {sections.map((section) => (
            <section key={section.title}>
              <h2 className="mb-3 text-xl font-semibold text-white">
                {section.title}
              </h2>

              <p className="leading-8 text-slate-400">
                {section.content}
              </p>
            </section>
          ))}

          <section>
            <h2 className="mb-3 text-xl font-semibold text-white">
              8. Autoridad de control
            </h2>

            <p className="leading-8 text-slate-400">
              La Agencia de Acceso a la Información Pública
              es la autoridad de control en materia de
              protección de datos personales en Argentina.
              Podés consultar información sobre tus derechos en{" "}
              <a
                href="https://www.argentina.gob.ar/aaip"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#00d5d0] hover:underline"
              >
                su sitio oficial
              </a>.
            </p>
          </section>

          <section className="rounded-2xl border border-[#00d5d0]/20 bg-[#00d5d0]/5 p-6 sm:p-8">

            <h2 className="mb-3 text-xl font-semibold text-white">
              Contacto
            </h2>

            <p className="mb-4 leading-7 text-slate-400">
              Para realizar consultas relacionadas con la
              privacidad o solicitar el ejercicio de tus
              derechos, podés comunicarte con nosotros.
            </p>

            <a
              href="mailto:kivrasaas@gmail.com"
              className="font-medium text-[#00d5d0] hover:underline"
            >
              kivrasaas@gmail.com
            </a>

          </section>

        </div>

        <footer className="mt-14 border-t border-white/10 pt-7 text-sm text-slate-500">
          &copy; {new Date().getFullYear()} Kivra.
          Todos los derechos reservados.
        </footer>

      </div>
    </main>
  )
}