import { argentinaDate, type ExchangeRate } from "./model";

export const BNA_URL = "https://www.bna.com.ar/Personas";
function plain(value: string) {
  return value.replace(/<[^>]*>/g, " ").replace(/&nbsp;|&#160;/gi, " ").replace(/&uacute;/gi, "ú").replace(/&oacute;/gi, "ó").replace(/&aacute;/gi, "á").replace(/\s+/g, " ").trim();
}
// BNA publishes separate billetes and divisas tables. Never use the divisa
// row as a fallback: billetes uses Argentine decimal commas and two decimals.
export function parseBnaRate(html: string, now = new Date()): ExchangeRate {
  const candidates: ExchangeRate[] = [];
  for (const match of html.matchAll(/<table\b[^>]*>[\s\S]*?<\/table>/gi)) {
    const table = match[0];
    const rows = [...table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)]
      .map(row => [...row[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(cell => plain(cell[1])));
    const head = rows.find(row => row.length >= 3 && /\d{2}\/\d{2}\/\d{4}/.test(row[0]) && /^compra$/i.test(row[1]) && /^venta$/i.test(row[2]));
    const dollar = rows.find(row => /^d[oó]lar\s+u\.?\s*s\.?\s*a\.?$/i.test(row[0] || ""));
    if (!head || !dollar || !/^\d{1,3}(?:\.\d{3})*,\d{2}$|^\d+,\d{2}$/.test(dollar[2] || "")) continue;
    const [day, month, year] = head[0].match(/\d{2}\/\d{2}\/\d{4}/)![0].split("/");
    const date = [year, month, day].join("-");
    const sale = Number(dollar[2].replace(/\./g, "").replace(",", "."));
    const today = argentinaDate(now);
    const age = (Date.parse(today) - Date.parse(date)) / 86400000;
    if (!Number.isFinite(sale) || sale <= 0 || sale > 100000 || !Number.isFinite(age) || age < 0 || age > 7 || new Date(date + "T12:00:00Z").toISOString().slice(0, 10) !== date) continue;
    candidates.push({ sale, date, source: "bna", observedAt: now.toISOString() });
  }
  if (candidates.length !== 1) throw new Error("No se pudo identificar una cotización de billetes válida.");
  return candidates[0];
}
export async function fetchBnaRate(): Promise<ExchangeRate> {
  const response = await fetch(BNA_URL, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8000), headers: { Accept: "text/html" } });
  if (!response.ok) throw new Error("Banco Nación no disponible.");
  return parseBnaRate(await response.text());
}
