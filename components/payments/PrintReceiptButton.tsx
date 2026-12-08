"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { Printer, X } from "lucide-react";
import { formatArgentinaDateTime } from "@/lib/datetime";

export interface ReceiptPayment {
  id: number;
  first_name: string;
  last_name: string;
  dni?: string | null;
  plan_name?: string | null;
  amount: number | string;
  payment_method: string;
  payment_date: string | Date;
  status: string;
  gym_name?: string | null;
  logo_url?: string | null;
}

export function isConfirmedPayment(status: string | null | undefined) {
  return ["completed", "completado", "paid", "pagado"].includes((status ?? "").trim().toLowerCase());
}

function safeLogo(value?: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value, window.location.origin);
    return url.protocol === "https:" || (url.protocol === "http:" && url.origin === window.location.origin) ? url.href : null;
  } catch { return null; }
}

function methodLabel(method: string): string {
  const value = (method ?? "").trim().toLowerCase();
  if (["cash", "efectivo"].includes(value)) return "Efectivo";
  if (["transfer", "transferencia", "bank_transfer"].includes(value)) return "Transferencia";
  if (["card", "tarjeta", "credit_card", "debit_card"].includes(value)) return "Tarjeta";
  if (["mercadopago", "mercado_pago", "mp"].includes(value)) return "Mercado Pago";
  return "Otro";
}

export function PrintReceiptButton({ payment, showLabel = false }: { payment: ReceiptPayment; showLabel?: boolean }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [logo, setLogo] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (open && dialog && !dialog.open) dialog.showModal();
  }, [open]);

  const amount = Number(payment.amount);
  if (!isConfirmedPayment(payment.status) || !Number.isFinite(amount) || amount < 0) return null;

  const gym = payment.gym_name?.trim() || "";
  const dni = String(payment.dni ?? "").trim();
  const hasDni = dni && !["sin dni", "null", "undefined", "-"].includes(dni.toLowerCase());
  const total = amount.toLocaleString("es-AR", { style: "currency", currency: "ARS", minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const rows = [
    ["Fecha", formatArgentinaDateTime(payment.payment_date, true)],
    ["Socio", [payment.first_name, payment.last_name].filter(Boolean).join(" ")],
    ...(hasDni ? [["DNI", dni]] : []),
    ["Concepto", payment.plan_name || "Membresía"],
    ["Método", methodLabel(payment.payment_method)],
  ];

  const handleOpen = () => {
    setLogo(safeLogo(payment.logo_url));
    setOpen(true);
  };

  return <>
    <Button type="button" variant="ghost" size={showLabel ? "sm" : "icon"} onClick={handleOpen} aria-label="Ver recibo" title="Ver recibo">
      <Printer className="w-4 h-4" />{showLabel && <span>Ver recibo</span>}
    </Button>
    {open && createPortal(
    <dialog ref={dialogRef} aria-label="Comprobante de pago" onClose={() => setOpen(false)} className="kivra-receipt-dialog fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-24px)] max-w-md overflow-y-auto rounded-2xl border border-border bg-card p-4 text-card-foreground shadow-xl backdrop:bg-black/70">
      {open && <>
        <style>{`
          @media print {
            body:has(> dialog.kivra-receipt-dialog[open]) > :not(dialog.kivra-receipt-dialog[open]) { display: none !important; }
            body:has(> dialog.kivra-receipt-dialog[open]) { margin: 0 !important; padding: 0 !important; overflow: visible !important; }
            body:has(dialog.kivra-receipt-dialog[open]) dialog.kivra-receipt-dialog[open],
            body:has(dialog.kivra-receipt-dialog[open]) dialog.kivra-receipt-dialog[open] .kivra-receipt-paper,
            body:has(dialog.kivra-receipt-dialog[open]) dialog.kivra-receipt-dialog[open] .kivra-receipt-paper * { visibility: visible !important; }
            dialog.kivra-receipt-dialog[open] { position: fixed !important; inset: 0 auto auto 0 !important; margin: 0 !important; width: 100% !important; max-width: none !important; height: auto !important; max-height: none !important; overflow: visible !important; padding: 0 !important; border: 0 !important; border-radius: 0 !important; box-shadow: none !important; background: white !important; }
            dialog.kivra-receipt-dialog::backdrop { background: transparent !important; }
            .kivra-receipt-controls { display: none !important; }
            .kivra-receipt-paper { max-width: 480px; margin: 0 auto; border: 0 !important; break-inside: avoid; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
          }
        `}</style>
        <div className="kivra-receipt-controls mb-3 flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold">Comprobante de pago</h2>
          <Button type="button" variant="ghost" size="icon" aria-label="Cerrar recibo" onClick={() => dialogRef.current?.close()}><X className="h-5 w-5" /></Button>
        </div>
        <article className="kivra-receipt-paper rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-900 sm:p-6">
          <header className="space-y-1 border-b border-slate-200 pb-4 text-center">
            {logo && <img src={logo} alt="Logo del gimnasio" referrerPolicy="no-referrer" className="mx-auto mb-2 max-h-16 max-w-28 object-contain" onError={() => setLogo(null)} />}
            <p className="text-xl font-bold">Kivra</p>
            {gym && <p className="break-words font-medium">{gym}</p>}
            <h3 className="pt-2 text-lg font-bold">Comprobante de pago</h3>
            <p className="text-xs text-slate-600">Recibo N.º {String(payment.id).padStart(6, "0")}</p>
            <p className="font-semibold text-emerald-700">Pago confirmado</p>
          </header>
          <dl className="space-y-3 py-4">
            {rows.map(([label, value]) => <div key={label} className="grid grid-cols-[minmax(64px,1fr)_minmax(0,2fr)] gap-3">
              <dt className="text-slate-600">{label}</dt><dd className="break-words text-right font-medium">{value}</dd>
            </div>)}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-4 font-bold">
              <dt>Total abonado</dt><dd className="text-xl text-cyan-700">{total}</dd>
            </div>
          </dl>
          <footer className="space-y-1 border-t border-slate-200 pt-4 text-center">
            <p>¡Gracias por tu pago!</p><p className="text-xs text-slate-600">Comprobante interno no fiscal</p>
          </footer>
        </article>
        <div className="kivra-receipt-controls mt-4 space-y-2">
          <Button type="button" className="w-full" onClick={() => window.print()}><Printer className="h-4 w-4" /> Imprimir / Guardar PDF</Button>
          <Button type="button" variant="outline" className="w-full" onClick={() => dialogRef.current?.close()}>Cerrar recibo</Button>
        </div>
      </>}
    </dialog>, document.body)}
  </>;
}
