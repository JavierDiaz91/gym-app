"use client";

import { Button } from "@/components/ui/button";
import { Printer } from "lucide-react";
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

function escapeHtml(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  } as Record<string, string>)[char]);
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
  if (!isConfirmedPayment(payment.status)) return null;

  const handlePrint = () => {
    const amount = Number(payment.amount);
    if (!Number.isFinite(amount) || amount < 0) return;
    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      window.alert("Permití las ventanas emergentes para visualizar el recibo.");
      return;
    }
    printWindow.opener = null;
    const logo = safeLogo(payment.logo_url);
    const gym = payment.gym_name?.trim() || "";
    const dni = String(payment.dni ?? "").trim();
    const hasDni = dni && !["sin dni", "null", "undefined", "-"].includes(dni.toLowerCase());
    const row = (label: string, value: unknown) => `<div class="row"><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`;
    printWindow.document.write(`<!doctype html>
<html lang="es-AR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer">
<title>Recibo de pago ${escapeHtml(payment.id)}</title>
<style>
*{box-sizing:border-box} body{margin:0;padding:16px;background:#f1f5f9;color:#172033;font:15px/1.5 system-ui,sans-serif} main{max-width:480px;margin:16px auto;background:white;border:1px solid #dbe2ea;border-radius:16px;padding:24px;overflow-wrap:anywhere} header{text-align:center;border-bottom:1px solid #dbe2ea;padding-bottom:20px} img{display:block;max-width:120px;max-height:80px;object-fit:contain;margin:0 auto 12px} h1{font-size:22px;margin:8px 0} p{margin:6px 0} .muted,dt{color:#475569} .confirmed{color:#047857;font-weight:600} dl{margin:20px 0} .row{display:grid;grid-template-columns:minmax(72px,1fr) minmax(0,2fr);gap:12px;margin:12px 0} dd{margin:0;text-align:right;font-weight:600} .total{border-top:1px solid #dbe2ea;padding-top:16px;font-size:20px;font-weight:700;color:#0e7490} footer{text-align:center;border-top:1px solid #dbe2ea;padding-top:16px} button{width:100%;margin-top:16px;border:0;border-radius:8px;padding:13px;background:#0e7490;color:white;font:inherit;font-weight:600;cursor:pointer} @media(max-width:360px){main{padding:16px}body{padding:8px}} @media print{body{padding:0;background:white}main{margin:0 auto;border:0;box-shadow:none;break-inside:avoid}button{display:none}}
</style></head><body><main><header>
${logo ? `<img src="${escapeHtml(logo)}" alt="Logo del gimnasio" referrerpolicy="no-referrer">` : ""}
<strong>Kivra</strong>${gym ? `<p>${escapeHtml(gym)}</p>` : ""}
<h1>Comprobante de pago</h1><p class="muted">Recibo N.º ${escapeHtml(String(payment.id).padStart(6, "0"))}</p><p class="confirmed">Pago confirmado</p></header>
<dl>${row("Fecha", formatArgentinaDateTime(payment.payment_date, true))}${row("Socio", [payment.first_name, payment.last_name].filter(Boolean).join(" "))}${hasDni ? row("DNI", dni) : ""}${row("Concepto", payment.plan_name || "Membresía")}${row("Método", methodLabel(payment.payment_method))}<div class="row total"><dt>Total abonado</dt><dd>${escapeHtml(amount.toLocaleString("es-AR", { style: "currency", currency: "ARS", minimumFractionDigits: 2, maximumFractionDigits: 2 }))}</dd></div></dl>
<footer><p>¡Gracias por tu pago!</p><p class="muted">Comprobante interno no fiscal</p><button type="button" id="print-receipt">Imprimir / Guardar PDF</button></footer></main></body></html>`);
    printWindow.document.close();
    printWindow.document.getElementById("print-receipt")?.addEventListener("click", () => printWindow.print());
  };

  return <Button type="button" variant="ghost" size={showLabel ? "sm" : "icon"} onClick={handlePrint} aria-label="Ver recibo" title="Ver recibo"><Printer className="w-4 h-4" />{showLabel && <span>Ver recibo</span>}</Button>;
}