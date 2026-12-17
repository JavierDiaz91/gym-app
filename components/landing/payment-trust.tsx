
import Image from "next/image"

import {
  ShieldCheck,
  RefreshCw,
  ExternalLink,
  Wallet,
} from "lucide-react"

const benefits = [
  {
    icon: ShieldCheck,
    title: "Pagos seguros",
    description:
      "Procesamiento de pagos mediante Mercado Pago Checkout Pro.",
  },
  {
    icon: RefreshCw,
    title: "Gestión automática",
    description:
      "Actualización de pagos y membresías tras la confirmación del cobro.",
  },
  {
    icon: Wallet,
    title: "Cobros conectados",
    description:
      "Vinculá la cuenta de Mercado Pago de tu gimnasio y gestioná tus cobros.",
  },
]

export function PaymentTrust() {
  const certificate =
    "/certificates/mercadopago-checkout-pro.pdf"

  return (
    <section
      aria-labelledby="payment-trust-title"
      className="relative isolate overflow-hidden border-t border-white/[0.06] bg-[#071320] py-9 text-white sm:py-12 lg:py-14"
    >

      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 overflow-hidden"
      >
        <div className="absolute -left-32 top-0 size-80 rounded-full bg-sky-500/[0.06] blur-[120px]" />

        <div className="absolute -right-32 bottom-0 size-80 rounded-full bg-[#00d5d0]/[0.06] blur-[120px]" />
      </div>

      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10">

        {/* Encabezado */}
        <div className="mx-auto mb-6 max-w-3xl text-center sm:mb-8">

          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#00d5d0]">
            Seguridad y confianza
          </p>

          <h2
            id="payment-trust-title"
            className="mt-2.5 text-3xl font-semibold leading-tight tracking-[-0.045em] sm:text-4xl lg:text-[2.75rem]"
          >

            Simplificá tus cobros.{" "}

            <span className="bg-gradient-to-r from-sky-400 to-[#00d5d0] bg-clip-text text-transparent">
              Conectá tus pagos.
            </span>

          </h2>

          <p className="mx-auto mt-3 max-w-2xl text-sm leading-relaxed text-slate-400 sm:text-base">
            Gestioná los pagos de tu gimnasio con la
            integración de Mercado Pago Checkout Pro.
          </p>

        </div>

        {/* Beneficios */}
        <div className="grid grid-cols-1 items-stretch gap-3 sm:gap-4 md:grid-cols-3">

          {benefits.map(({ icon: Icon, title, description }) => (
            <article
              key={title}
              className="flex min-w-0 items-start gap-3 rounded-xl border border-white/[0.08] bg-[#0b1927] p-4 transition-colors hover:border-[#00d5d0]/25 sm:p-5"
            >

              <div className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-[#00d5d0]/15 bg-[#00d5d0]/10">

                <Icon
                  aria-hidden="true"
                  className="size-5 text-[#00d5d0]"
                  strokeWidth={1.7}
                />

              </div>

              <div className="min-w-0">

                <h3 className="text-base font-semibold tracking-tight text-white">
                  {title}
                </h3>

                <p className="mt-1.5 text-sm leading-relaxed text-slate-400">
                  {description}
                </p>

              </div>

            </article>
          ))}

        </div>

        {/* Certificación profesional */}
        <div className="relative mt-4 overflow-hidden rounded-2xl border border-[#00d5d0]/20 bg-gradient-to-br from-[#0d2430] to-[#091522] p-4 sm:p-5 lg:p-6">

          <div className="flex min-w-0 flex-col items-center gap-4 text-center md:flex-row md:text-left lg:gap-6">

            {/* Insignia oficial */}
            <div className="flex shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-[#071320]/70 p-3">

              <Image
                src="/certificates/mercadopago-checkout-pro-badge.svg"
                alt="Insignia oficial Mercado Pago Checkout Pro"
                width={276}
                height={200}
                unoptimized
                className="h-auto w-24 object-contain sm:w-28"
              />

            </div>

            {/* Información profesional */}
            <div className="min-w-0 flex-1">

              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#00d5d0] sm:text-xs">
                Certificación profesional
              </p>

              <h3 className="mt-1.5 text-xl font-semibold tracking-tight text-white sm:text-2xl">
                Mercado Pago · Checkout Pro
              </h3>

              <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-400">
                Integración desarrollada por un profesional
                certificado en Mercado Pago Checkout Pro.
              </p>

            </div>

            {/* Certificado original */}
            <a
              href={certificate}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Ver certificación profesional de Mercado Pago Checkout Pro en una nueva pestaña"
              className="inline-flex min-h-11 w-full shrink-0 items-center justify-center gap-2 rounded-xl border border-[#00d5d0]/25 bg-[#00d5d0]/10 px-5 text-sm font-semibold text-[#00d5d0] transition-colors hover:bg-[#00d5d0]/20 sm:w-auto"
            >

              Ver certificación

              <ExternalLink
                aria-hidden="true"
                className="size-4 shrink-0"
              />

            </a>

          </div>

        </div>

      </div>
    </section>
  )
}
