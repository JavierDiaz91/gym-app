
import Image from "next/image"
import { ShieldCheck, RefreshCw, ExternalLink } from "lucide-react"

export function PaymentTrust() {
  const certificate = "/certificates/mercadopago-checkout-pro.pdf"

  return (
    <section
      aria-labelledby="payment-trust-title"
      className="border-t border-white/[0.06] bg-[#071320] py-16 text-white lg:py-24"
    >
      <div className="mx-auto max-w-7xl px-6 sm:px-8">
        <div className="mx-auto max-w-3xl text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-300">
            Seguridad y confianza
          </p>

          <h2
            id="payment-trust-title"
            className="mt-5 text-4xl font-semibold tracking-tight sm:text-5xl"
          >
            Gestioná tus cobros con confianza
          </h2>

          <p className="mt-5 text-base leading-7 text-slate-400 sm:text-lg">
            Simplificá los pagos de tu gimnasio con la integración de
            Mercado Pago Checkout Pro.
          </p>
        </div>

        <div className="mx-auto mt-10 grid max-w-4xl gap-4 sm:grid-cols-2">

          <div className="rounded-2xl border border-white/10 bg-[#0c1e2d] p-6">
            <ShieldCheck
              aria-hidden="true"
              className="h-8 w-8 text-cyan-300"
            />

            <h3 className="mt-4 text-lg font-semibold">
              Pagos seguros
            </h3>

            <p className="mt-2 text-sm leading-6 text-slate-300">
              Procesamiento de pagos a través de Mercado Pago.
            </p>
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#0c1e2d] p-6">
            <RefreshCw
              aria-hidden="true"
              className="h-8 w-8 text-cyan-300"
            />

            <h3 className="mt-4 text-lg font-semibold">
              Acreditación automática
            </h3>

            <p className="mt-2 text-sm leading-6 text-slate-300">
              Actualización de pagos y membresías en Kivra tras la
              confirmación del pago.
            </p>
          </div>

          <div className="flex flex-col gap-4 rounded-2xl border border-cyan-400/20 bg-[#0c1e2d] p-6 sm:col-span-2 sm:flex-row sm:items-center">
           <Image
  src="/certificates/mercadopago-checkout-pro-badge.svg"
  alt="Insignia oficial Mercado Pago Checkout Pro"
  width={276}
  height={200}
  unoptimized
  className="h-auto w-24 shrink-0 sm:w-28"
/>

            <div>
              <h3 className="text-lg font-semibold">
                Integración desarrollada por un profesional certificado
              </h3>

              <p className="mt-1 text-sm font-medium text-cyan-300">
                Mercado Pago · Checkout Pro
              </p>

              <p className="mt-1 text-sm text-slate-400">
                Tecnología y confianza para los cobros de tu gimnasio.
              </p>
            </div>

            <a
              href={certificate}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-cyan-400/40 px-4 py-3 text-sm font-semibold text-cyan-300 transition-colors hover:bg-cyan-400/10 sm:ml-auto sm:shrink-0"
            >
              Ver certificación
              <ExternalLink aria-hidden="true" className="h-4 w-4" />
            </a>

          </div>
        </div>
      </div>
    </section>
  )
}
