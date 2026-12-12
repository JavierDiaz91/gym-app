export interface Plan {
  id: number;
  name: string;
  price: number | string;
  duration_months: number;
  description?: string | null;
  is_active: boolean;
  includes_classes?: boolean;
  weekly_class_limit?: number | null;
  access_mode?: string | null;
  duration_days?: number | null;
  max_entries?: number | null;
}
export const isTraditional = (plan: Plan) => plan.access_mode == null || plan.access_mode === "monthly";
export const formatPrice = (price: Plan["price"]) => Number.isFinite(Number(price)) ? new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 2 }).format(Number(price)) : "—";
