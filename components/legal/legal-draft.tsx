import Link from "next/link"
import { ArrowLeft, FileText, AlertCircle } from "lucide-react"
import { legalLinks } from "@/lib/legal-preview"

export interface LegalDocument {
  title: string
  introduction: string
  sections: { title: string; paragraphs: string[] }[]
}

export function LegalDraft({ document }: { document: LegalDocument }) {
  return (
    <main className="min-h-screen bg-[#071320] text-slate-300">
      <div className="mx-auto max-w-4xl px-5 py-8 sm:px-8 sm:py-12">
        <Link href="/" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[#00d5d0] hover:underline">
          <ArrowLeft aria-hidden="true" className="size-4" /> Volver a Kivra
        </Link>
        <header className="mt-6 border-b border-white/10 pb-7">
          <div className="mb-4 flex items-center gap-3">
            <img src="/icon.svg" alt="" width={42} height={42} />
            <span className="text-2xl font-semibold tracking-tight text-white">kivra</span>
          </div>
          <p className="flex items-center gap-2 text-sm font-semibold text-[#00d5d0]"><FileText aria-hidden="true" className="size-4" /> Información legal</p>
          <h1 className="mt-3 text-3xl font-bold tracking-tight text-white sm:text-5xl">{document.title}</h1>
          <p className="mt-4 max-w-3xl leading-7 text-slate-400">{document.introduction}</p>
          <div role="note" className="mt-5 flex items-start gap-3 rounded-xl border border-amber-400/25 bg-amber-400/5 p-4 text-sm leading-relaxed text-amber-200">
            <AlertCircle aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
            <div><strong>Borrador para revisión · versión 0.1 · 18/12/2026</strong><p className="mt-1">No vigente. Pendiente de confirmar identidad, condiciones comerciales y revisión legal. Este texto no constituye un contrato ni una declaración de cumplimiento.</p></div>
          </div>
        </header>
        <nav aria-label="Documentos legales" className="my-6 flex flex-wrap gap-2">
          {legalLinks.map(link => (
            <Link key={link.href} href={link.href} aria-current={document.title === link.label ? "page" : undefined} className="inline-flex min-h-10 items-center rounded-lg border border-white/10 px-3 py-2 text-sm text-[#00d5d0] hover:bg-white/5">{link.label}</Link>
          ))}
        </nav>
        <nav aria-label="Contenido del documento" className="mb-9 rounded-xl border border-white/10 bg-[#0b1927] p-5">
          <p className="mb-3 font-semibold text-white">Contenido</p>
          <ol className="grid gap-2 sm:grid-cols-2">
            {document.sections.map((section, i) => <li key={section.title}><a className="text-sm text-slate-300 hover:text-[#00d5d0] hover:underline" href={`#apartado-${i + 1}`}>{i + 1}. {section.title}</a></li>)}
          </ol>
        </nav>
        <div className="space-y-8">
          {document.sections.map((section, i) => (
            <section key={section.title} id={`apartado-${i + 1}`} className="scroll-mt-6">
              <h2 className="mb-3 text-xl font-semibold text-white">{i + 1}. {section.title}</h2>
              {section.paragraphs.map((paragraph, index) => <p key={index} className="mt-2.5 leading-7 text-slate-400">{paragraph}</p>)}
            </section>
          ))}
        </div>
        <section className="mt-10 rounded-xl border border-[#00d5d0]/20 bg-[#00d5d0]/5 p-5">
          <h2 className="text-lg font-semibold text-white">Consultas</h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-400">Canal actual de contacto de Kivra: <a className="font-semibold text-[#00d5d0] hover:underline" href="mailto:kivrasaas@gmail.com">kivrasaas@gmail.com</a>. Para información sobre derechos de datos personales, consultá a la <a href="https://www.argentina.gob.ar/aaip" className="text-[#00d5d0] hover:underline">AAIP</a>.</p>
        </section>
        <footer className="mt-8 border-t border-white/10 pt-5 text-sm text-slate-500">Kivra · Documento en revisión, no vigente.</footer>
      </div>
    </main>
  )
}
