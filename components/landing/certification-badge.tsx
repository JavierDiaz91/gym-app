
import Image from "next/image";
import { ExternalLink } from "lucide-react";

interface CertificationBadgeProps {
  variant?: "hero" | "footer";
}

export function CertificationBadge({
  variant = "footer",
}: CertificationBadgeProps) {
  const certificate = "/certificates/mercadopago-checkout-pro.pdf";
  const badge = "/certificates/mercadopago-checkout-pro-badge.svg";
  const isHero = variant === "hero";

  return (
    <a
      href={certificate}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Ver certificado de Mercado Pago Checkout Pro"
      className={`group inline-flex max-w-full items-center gap-3
        rounded-2xl border border-cyan-400/20
        bg-[#0b1b2b]/80 transition-all
        hover:border-cyan-400/50 hover:bg-[#102536]
        ${isHero ? "px-4 py-3" : "px-3 py-2"}`}
    >
      <Image
        src={badge}
        alt="Insignia oficial Mercado Pago Checkout Pro"
        width={276}
        height={200}
        unoptimized
        className={`shrink-0 object-contain
          ${isHero ? "h-auto w-20" : "h-auto w-16"}`}
      />

      <div className="min-w-0">
        <p className="text-[10px] font-bold uppercase tracking-wider text-cyan-300">
          Desarrollador certificado
        </p>

        <p className="mt-1 text-xs font-semibold text-slate-200">
          Mercado Pago · Checkout Pro
        </p>

        <p className="mt-1 flex items-center gap-1 text-[11px] text-slate-400 group-hover:text-cyan-300">
          Ver certificado
          <ExternalLink
            aria-hidden="true"
            className="h-3 w-3 shrink-0"
          />
        </p>
      </div>
    </a>
  );
}
