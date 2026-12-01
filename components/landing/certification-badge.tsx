
import Image from "next/image";
import { Award, ExternalLink } from "lucide-react";

interface CertificationBadgeProps {
  variant?: "hero" | "footer";
}

export function CertificationBadge({
  variant = "footer",
}: CertificationBadgeProps) {
  const certificate = "/certificates/mercadopago-checkout-pro.pdf";

  if (variant === "hero") {
    return (
      <a
        href={certificate}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Ver certificación Mercado Pago Checkout Pro"
        className="group inline-flex items-center gap-4 rounded-2xl border border-cyan-400/20 bg-[#0b1b2b]/80 px-4 py-3 transition-all hover:border-cyan-400/50 hover:bg-[#102536]"
      >
        <div className="text-right">
          <p className="text-[10px] font-bold uppercase tracking-wider text-cyan-300">
            Desarrollador certificado
          </p>

          <p className="mt-1 text-xs font-medium text-slate-200">
            Mercado Pago · Checkout Pro
          </p>

          <p className="mt-1 flex items-center justify-end gap-1 text-[11px] text-slate-400 group-hover:text-cyan-300">
            Ver certificación
            <ExternalLink className="h-3 w-3" />
          </p>
        </div>

        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border border-cyan-400/40 bg-cyan-400/10 shadow-[0_0_20px_rgba(0,213,208,0.15)]">
          <Award
            className="h-8 w-8 text-cyan-300"
            strokeWidth={1.5}
          />
        </div>
      </a>
    );
  }

  return (
    <a
      href={certificate}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Ver certificado oficial de Mercado Pago Checkout Pro"
      className="group inline-flex max-w-full items-center gap-3 rounded-xl border border-cyan-400/25 bg-[#0b1b2b] p-2.5 transition-all hover:border-cyan-400/60 hover:bg-[#102536]"
    >
      <Image
        src="/certificates/mercadopago-checkout-pro.webp"
        alt="Miniatura del certificado oficial Checkout Pro"
        width={84}
        height={64}
        className="h-16 w-[84px] shrink-0 rounded-md bg-white object-contain"
      />

      <div>
        <p className="text-[10px] font-bold uppercase tracking-wider text-cyan-300">
          Desarrollador certificado
        </p>

        <p className="mt-1 text-xs font-semibold text-slate-200">
          Mercado Pago · Checkout Pro
        </p>

        <p className="mt-1 flex items-center gap-1 text-[11px] text-slate-400 group-hover:text-cyan-300">
          Ver certificado oficial
          <ExternalLink className="h-3 w-3" />
        </p>
      </div>
    </a>
  );
}
