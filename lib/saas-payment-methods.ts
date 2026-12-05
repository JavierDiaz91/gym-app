export type SaaSPaymentMethod =
  | "cash"
  | "mercadopago"
  | "bank_transfer"
  | "unknown"
  | "conflict";

export function getSaaSPaymentMethodLabel(
  method: unknown
): string {
  switch (method) {
    case "cash":
      return "Efectivo";

    case "mercadopago":
      return "Mercado Pago";

    case "bank_transfer":
      return "Transferencia bancaria";

    case "conflict":
      return "Acreditación en revisión";

    default:
      return "Medio de pago no registrado";
  }
}

export function getSaaSPaymentReferenceLabel(
  method: unknown
): string {
  switch (method) {
    case "cash":
      return "Referencia del recibo";

    case "mercadopago":
      return "ID de operación Mercado Pago";

    case "bank_transfer":
      return "Número de operación bancaria";

    default:
      return "Referencia del pago";
  }
}