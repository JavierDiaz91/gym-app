import Image from "next/image"
import Link from "next/link"
import { ArrowRight, CheckCircle2, CreditCard, ExternalLink, Link2, Smartphone, Wallet, ShieldCheck } from "lucide-react"

const steps = [
  { icon: Link2, title: "Vinculá tu cuenta", detail: "Conectá la cuenta de Mercado Pago de tu gimnasio desde Kivra." },
  { icon: Smartphone, title: "El alumno paga", detail: "Desde su portal, elige pagar su membresía y continúa en Mercado Pago." },
  { icon: CheckCircle2, title: "Kivra registra el cobro", detail: "Cuando Mercado Pago confirma la aprobación, Kivra actualiza el pago y la membresía." },
]

const methods = [
  { icon: Wallet, label: "Dinero en cuenta", detail: "Saldo disponible en Mercado Pago." },
  { icon: CreditCard, label: "Tarjeta de débito", detail: "Tarjetas habilitadas por Mercado Pago." },
  { icon: CreditCard, label: "Tarjeta de crédito", detail: "Medios y condiciones disponibles en el checkout." },
]

export function PaymentTrust() {
  return (
    <section id="cobros" aria-labelledby="payment-trust-title" className="scroll-mt-24 border-y border-landing-line/[0.06] bg-landing-payment py-10 text-landing-ink sm:py-12 lg:py-16">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10">
        <div className="overflow-hidden rounded-2xl border border-[#00d5d0]/25 bg-gradient-to-br from-landing-payment-start via-landing-payment-mid to-landing-gradient-end">
          <div className="grid items-start gap-8 p-5 sm:p-8 lg:grid-cols-[0.85fr_1.15fr] lg:gap-12 lg:p-10">
            <div>
              <p className="mb-3 inline-flex items-center gap-2 rounded-full border border-[#00d5d0]/25 bg-[#00d5d0]/5 px-3 py-1.5 text-xs font-medium text-landing-brand">
                <ShieldCheck aria-hidden="true" className="size-4" /> Integración con Mercado Pago Checkout Pro
              </p>
              <h2 id="payment-trust-title" className="text-3xl font-semibold leading-tight tracking-[-0.045em] sm:text-4xl lg:text-5xl">
                Simplificá tus cobros. <span className="block text-landing-brand">Recibí pagos online.</span>
              </h2>
              <p className="mt-4 max-w-xl text-sm leading-relaxed text-landing-copy sm:text-base">
                Tus alumnos pueden abonar su membresía desde Kivra. El pago se procesa en el entorno de Mercado Pago y se acredita en la cuenta vinculada, según sus condiciones de acreditación.
              </p>
              <Link href="#contacto" className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#00d5d0] px-5 py-3 text-sm font-semibold text-[#071320] hover:bg-[#2ae8e2]">
                Conocé cómo cobrar con Kivra <ArrowRight aria-hidden="true" className="size-4" />
              </Link>
            </div>
            <div className="min-w-0">
              <h3 className="mb-4 text-lg font-semibold">¿Cómo funciona?</h3>
              <ol className="divide-y divide-landing-line/10 rounded-xl border border-landing-line/10 bg-landing-surface/60">
                {steps.map(({ icon: Icon, title, detail }, index) => (
                  <li key={title} className="flex items-start gap-4 p-4 sm:p-5">
                    <div className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-[#00d5d0]/10 text-landing-brand">
                      <Icon aria-hidden="true" className="size-5" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-landing-ink">{index + 1}. {title}</p>
                      <p className="mt-1 text-sm leading-relaxed text-landing-muted">{detail}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>
          <div className="border-t border-landing-line/10 bg-landing-section/60 px-5 py-6 sm:px-8 lg:px-10">
            <h3 className="mb-4 text-lg font-semibold">Medios de pago para tus alumnos</h3>
            <div className="grid gap-3 sm:grid-cols-3">
              {methods.map(({ icon: Icon, label, detail }) => (
                <div key={label} className="flex items-start gap-3 rounded-xl border border-landing-line/10 bg-landing-card p-4">
                  <Icon aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-landing-brand" />
                  <div>
                    <p className="font-semibold text-landing-ink">{label}</p>
                    <p className="mt-1 text-sm text-landing-muted">{detail}</p>
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-3 text-xs leading-relaxed text-landing-muted">Los medios disponibles, comisiones, cuotas y plazos de acreditación dependen de Mercado Pago y de las condiciones de cada cuenta.</p>
          </div>
          <div className="flex flex-col items-start gap-4 border-t border-landing-line/10 px-5 py-5 sm:px-8 md:flex-row md:items-center lg:px-10">
            <Image src="/certificates/mercadopago-checkout-pro-badge.svg" alt="Insignia Mercado Pago Checkout Pro" width={276} height={200} unoptimized className="h-auto w-24 shrink-0 object-contain" />
            <div className="min-w-0 flex-1">
              <h3 className="font-semibold">Integración con certificación profesional</h3>
              <p className="mt-1 text-sm text-landing-muted">Desarrollada por un profesional certificado en Mercado Pago Checkout Pro.</p>
            </div>
            <a href="/certificates/mercadopago-checkout-pro.pdf" target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#00d5d0]/25 px-4 py-2 text-sm font-semibold text-landing-brand hover:bg-[#00d5d0]/10">
              Ver certificación <ExternalLink aria-hidden="true" className="size-4" />
            </a>
          </div>
        </div>
      </div>
    </section>
  )
}
