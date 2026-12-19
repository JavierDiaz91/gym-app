import Image from "next/image"
import { ExternalLink } from "lucide-react"

interface CertificationBadgeProps {
  variant?: "hero" | "footer"
}

export function CertificationBadge({
  variant = "footer",
}: CertificationBadgeProps) {
  const certificate =
    "/certificates/mercadopago-checkout-pro.pdf"

  const badge =
    "/certificates/mercadopago-checkout-pro-badge.svg"

  const isHero = variant === "hero"

  return (
    <a
      href={certificate}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Ver certificado profesional de Mercado Pago Checkout Pro en una nueva pestaña"
      className={`group inline-flex max-w-full items-center gap-3 rounded-xl border border-[#00d5d0]/15 bg-landing-card transition-colors duration-300 hover:border-[#00d5d0]/35 hover:bg-landing-highlight focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-landing-brand ${
        isHero ? "px-4 py-3" : "px-3 py-3"
      }`}
    >

      <div className="flex shrink-0 items-center justify-center rounded-lg border border-landing-line/[0.06] bg-landing-surface p-2">

        <Image
          src={badge}
          alt="Insignia oficial Mercado Pago Checkout Pro"
          width={276}
          height={200}
          unoptimized
          className={`h-auto object-contain ${
            isHero ? "w-20" : "w-16"
          }`}
        />

      </div>

      <div className="min-w-0">

        <p className="text-[10px] font-semibold uppercase tracking-wider text-landing-brand">
          Desarrollador certificado
        </p>

        <p className="mt-1 text-xs font-semibold leading-relaxed text-landing-copy-strong">
          Mercado Pago · Checkout Pro
        </p>

        <p className="mt-2 flex items-center gap-1.5 text-[11px] text-landing-muted transition-colors group-hover:text-landing-brand">

          Ver certificado

          <ExternalLink
            aria-hidden="true"
            className="size-3 shrink-0"
          />

        </p>

      </div>

    </a>
  )
}