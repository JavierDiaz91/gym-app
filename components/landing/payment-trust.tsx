"use client"

import { useRef } from "react"
import { Award, ShieldCheck, RefreshCw, ExternalLink, X } from "lucide-react"

export function PaymentTrust() {
  const dialog = useRef<HTMLDialogElement>(null)
  const certificate = "/certificates/mercadopago-checkout-pro.pdf"
  return (
    <section aria-labelledby="payment-trust-title" className="border-t border-white/[0.06] bg-[#071320] py-16 text-white lg:py-24">
      <div className="mx-auto max-w-7xl px-6 sm:px-8">
        <div className="mx-auto max-w-3xl text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-300">Seguridad y confianza</p>
          <h2 id="payment-trust-title" className="mt-5 text-4xl font-semibold tracking-tight sm:text-5xl">Gestioná tus cobros con confianza</h2>
          <p className="mt-5 text-base leading-7 text-slate-400 sm:text-lg">Simplificá los pagos de tu gimnasio con la integración de Mercado Pago Checkout Pro.</p>
        </div>
        <div className="mx-auto mt-10 grid max-w-4xl gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-white/10 bg-[#0c1e2d] p-6">
            <ShieldCheck aria-hidden="true" className="h-8 w-8 text-cyan-300" />
            <h3 className="mt-4 text-lg font-semibold">Pagos seguros</h3>
            <p className="mt-2 text-sm leading-6 text-slate-300">Procesamiento de pagos a través de Mercado Pago.</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-[#0c1e2d] p-6">
            <RefreshCw aria-hidden="true" className="h-8 w-8 text-cyan-300" />
            <h3 className="mt-4 text-lg font-semibold">Acreditación automática</h3>
            <p className="mt-2 text-sm leading-6 text-slate-300">Actualización de pagos y membresías en Kivra tras la confirmación del pago.</p>
          </div>
          <div className="flex flex-col gap-4 rounded-2xl border border-cyan-400/20 bg-[#0c1e2d] p-6 sm:col-span-2 sm:flex-row sm:items-center">
            <Award aria-hidden="true" className="h-10 w-10 shrink-0 text-cyan-300" />
            <div>
              <h3 className="text-lg font-semibold">Integración desarrollada por un profesional certificado</h3>
              <p className="mt-1 text-sm font-medium text-cyan-300">Mercado Pago · Checkout Pro</p>
              <p className="mt-1 text-sm text-slate-400">Javier Diaz · 30 de noviembre de 2026</p>
            </div>
            <button type="button" onClick={() => dialog.current?.showModal()} className="rounded-xl border border-cyan-400/40 px-4 py-3 text-sm font-semibold text-cyan-300 hover:bg-cyan-400/10 sm:ml-auto sm:shrink-0">Ver certificación</button>
          </div>
        </div>
      </div>
      <dialog ref={dialog} aria-labelledby="certificate-title" className="fixed inset-0 m-auto w-[94vw] max-w-5xl max-h-[90dvh] overflow-auto rounded-2xl border border-cyan-400/20 bg-[#0c1e2d] p-4 text-white backdrop:bg-black/80 sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-4">
          <h2 id="certificate-title" className="text-lg font-semibold">Certificación Mercado Pago Checkout Pro</h2>
          <button type="button" autoFocus onClick={() => dialog.current?.close()} aria-label="Cerrar certificado" className="rounded-lg p-2 hover:bg-white/10"><X className="h-5 w-5" /></button>
        </div>
        <iframe src={certificate} title="Certificado oficial de Javier Diaz" className="hidden h-[65dvh] w-full rounded-lg bg-white md:block" />
        <p className="text-sm text-slate-300 md:hidden">Abrí el certificado original en el visor PDF de tu dispositivo.</p>
        <a href={certificate} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex items-center gap-2 rounded-lg border border-cyan-400/40 px-4 py-3 text-sm font-semibold text-cyan-300">Abrir PDF original <ExternalLink className="h-4 w-4" /></a>
      </dialog>
    </section>
  )
}
