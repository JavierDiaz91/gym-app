import { FirstMembership } from "@/components/member/first-membership";
import {
  getSession,
  getMemberPaymentAvailabilityAction,
} from "@/app/actions";
import { redirect } from "next/navigation";
import Link from "next/link";
import { sql } from "@/lib/db";
import { formatArgentinaDateTime } from "@/lib/datetime";
import { PrintReceiptButton, type ReceiptPayment } from "@/components/payments/PrintReceiptButton";
import { CreditCard, Calendar, CheckCircle2, AlertTriangle, Clock, History, Lock } from "lucide-react";
import { PayButton } from "./PayButton"; // Creamos este cliente para el botón de pago

// Helper para formatear y traducir estados de pago
function formatPaymentMethod(method: string | null | undefined) {
  const value = (method || "").toLowerCase();
  if (["cash", "efectivo"].includes(value)) return "Efectivo";
  if (["transfer", "transferencia", "bank_transfer"].includes(value)) return "Transferencia";
  if (["card", "tarjeta", "credit_card", "debit_card"].includes(value)) return "Tarjeta";
  if (["mercadopago", "mercado_pago", "mp"].includes(value)) return "Mercado Pago";
  return method || "Sin especificar";
}

function formatStatus(status: string) {
  const normalized = status?.toLowerCase() || "";
  
  switch (normalized) {
    case "completed":
    case "completado":
    case "paid":
    case "pagado":
      return { text: "Completado", className: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20" };
    case "pending":
    case "pendiente":
      return { text: "Pendiente", className: "bg-amber-500/10 text-amber-600 border-amber-500/20" };
    case "failed":
    case "fallido":
    case "rejected":
      return { text: "Fallido", className: "bg-red-500/10 text-red-600 border-red-500/20" };
    default:
      return { text: status || "Sin confirmar", className: "bg-slate-500/10 text-slate-600 border-slate-500/20" };
  }
}

// Helper para formatear fechas de forma limpia evitando desfasajes UTC
function formatDate(dateString: string | null | undefined) {
  if (!dateString) return "-";
  return new Date(dateString).toLocaleDateString("es-AR", {
    timeZone: "UTC",
    day: "numeric",
    month: "numeric",
    year: "numeric",
  });
}

interface SubscriptionData {
  member_id: number;
  member_status: string;
  plan_id: number;
  start_date: string;
  end_date: string;
  status: string;
  plan_name: string;
  price: number;
  description: string;
  payment_status?: string;
  subscription_id: number;
  access_mode: string | null;
  max_entries: number | null;
  duration_days: number | null;
  total_days: number;
  remaining_days: number;
}

type PaymentData = ReceiptPayment;
const PAYMENT_PAGE_SIZE = 5;

export default async function MembershipPage({ searchParams }: {
  searchParams: Promise<{ page?: string | string[] }>;
}) {
  const { page } = await searchParams;
  const requestedPage = typeof page === "string" && /^\d+$/.test(page) && Number.isSafeInteger(Number(page)) ? Math.max(1, Number(page)) : 1;
  let paymentPage = 1;
  let totalPayments = 0;
  let totalPages = 1;
  let historyUnavailable = false;
  const session = await getSession();
  if (!session || session.role !== "member" || session.gymId == null) redirect("/login");

  const { available: paymentAvailable } =
    await getMemberPaymentAvailabilityAction();

  const userId = session.id;
  const directCheckoutEnabled = process.env.KIVRA_MEMBER_DIRECT_CHECKOUT_ENABLED === "true";

  // Only members with no subscription or payment history qualify for onboarding.
  const firstMembership = await sql`
    SELECT m.first_name, g.name AS gym_name
    FROM members m JOIN gyms g ON g.id = m.gym_id
    WHERE m.user_id = ${session.id} AND m.gym_id = ${session.gymId}
      AND m.status = 'active'
      AND NOT EXISTS (SELECT 1 FROM subscriptions s WHERE s.member_id = m.id)
      AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.member_id = m.id)
    LIMIT 1
  `.catch((error) => { console.error("First membership lookup failed", error); return []; });
  if (firstMembership[0]) {
    const [trainingAccess] = await sql`SELECT public.kivra_gym_module_enabled(${session.gymId}::integer, 'training', 'member') AS enabled`;
   return (
  <FirstMembership
    trainingEnabled={trainingAccess?.enabled === true}
    name={String(firstMembership[0].first_name)}
    gymName={String(firstMembership[0].gym_name)}
    directCheckout={directCheckoutEnabled}
    paymentAvailable={paymentAvailable}
  />
  );
}


  let subscription: SubscriptionData | null = null;
  let payments: PaymentData[] = [];
  let upcoming: SubscriptionData | null = null;
  let usedEntries: number | null = null;
  let expiredMembership: { plan_name: string; start_date: string; end_date: string } | null = null;
  let memberStatus: string | null = null;

  try {
    // 1. Obtener datos de la membresía + estado del socio (m.status)
   // 1. Obtener datos de membresía con Fallback al plan por defecto del gimnasio
const subResult = await sql`
  SELECT
    m.id AS member_id, m.status AS member_status,
    s.id AS subscription_id, s.plan_id, s.start_date, s.end_date, s.status AS subscription_status,
    s.payment_status, p.name AS plan_name, p.price, p.description, p.access_mode, p.max_entries, p.duration_days,
    (s.end_date::date - s.start_date::date) AS total_days,
    GREATEST(0, s.end_date::date - public.kivra_today()) AS remaining_days
  FROM members m
  JOIN subscriptions s ON s.member_id = m.id
  JOIN membership_plans p ON p.id = s.plan_id AND p.gym_id = m.gym_id
  WHERE m.user_id = ${userId}
    AND m.gym_id = ${session.gymId}
    AND s.status IN ('active', 'scheduled')
    AND s.start_date <= public.kivra_today()
    AND s.end_date > public.kivra_today()
  ORDER BY CASE WHEN s.payment_status = 'paid' THEN 0 ELSE 1 END, s.start_date DESC, s.id DESC
  LIMIT 1
`;

const subRows = Array.isArray(subResult) ? subResult : (subResult as any).rows || [];
subscription = (subRows[0] as SubscriptionData) || null;
const [memberInfo] = await sql`
  SELECT m.status AS member_status, previous.plan_name, previous.start_date, previous.end_date
  FROM members m
  LEFT JOIN LATERAL (
    SELECT p.name AS plan_name, s.start_date, s.end_date
    FROM subscriptions s
    JOIN membership_plans p ON p.id = s.plan_id AND p.gym_id = m.gym_id
    WHERE s.member_id = m.id AND s.payment_status = 'paid'
      AND s.status IN ('active', 'scheduled', 'expired') AND s.end_date <= public.kivra_today()
    ORDER BY s.end_date DESC, s.id DESC LIMIT 1
  ) previous ON TRUE
  WHERE m.user_id = ${userId} AND m.gym_id = ${session.gymId}
  LIMIT 1
`;
memberStatus = memberInfo?.member_status ?? null;
if (!subscription && memberInfo?.end_date) {
  expiredMembership = { plan_name: String(memberInfo.plan_name), start_date: memberInfo.start_date, end_date: memberInfo.end_date };
}
if (subscription?.access_mode === "entry_pack" && Number.isSafeInteger(Number(subscription.subscription_id))) {
  const attendanceResult = await sql`
    SELECT COUNT(*)::int AS used
    FROM attendance
    WHERE subscription_id = ${subscription.subscription_id}
      AND member_id = ${subscription.member_id}
  `;
  const attendanceRows = Array.isArray(attendanceResult) ? attendanceResult : (attendanceResult as any).rows || [];
  usedEntries = Number(attendanceRows[0]?.used ?? 0);
}

    const futureRows = await sql`
      SELECT m.id AS member_id, m.status AS member_status,
        s.id AS subscription_id, s.plan_id, s.start_date, s.end_date, s.status,
        s.payment_status, p.name AS plan_name, p.price, p.description, p.access_mode
      FROM members m
      JOIN subscriptions s ON s.member_id = m.id
      JOIN membership_plans p ON p.id = s.plan_id AND p.gym_id = m.gym_id
      WHERE m.user_id = ${userId} AND m.gym_id = ${session.gymId}
        AND s.status = 'scheduled' AND s.start_date > public.kivra_today() AND s.end_date > public.kivra_today()
      ORDER BY s.start_date ASC LIMIT 1
    `;
    upcoming = (futureRows[0] as SubscriptionData) || null;

  } catch (error) {
    console.error("Error al obtener datos de membresía:", error);
  }

  // El historial se consulta independientemente de la membresía vigente.
  try {
    const [count] = await sql`
      SELECT COUNT(*)::int AS total
      FROM payments p JOIN members m ON m.id = p.member_id
      WHERE m.user_id = ${userId} AND m.gym_id = ${session.gymId}
    `;
    totalPayments = Number(count?.total ?? 0);
    totalPages = Math.max(1, Math.ceil(totalPayments / PAYMENT_PAGE_SIZE));
    paymentPage = Math.min(requestedPage, totalPages);
    const payResult = await sql`
      SELECT p.id, p.amount, p.payment_method, p.status,
        (p.payment_date AT TIME ZONE 'UTC') AS payment_date,
        m.first_name, m.last_name, m.dni,
        mp.name AS plan_name, g.name AS gym_name, g.logo_url
      FROM payments p
      JOIN members m ON m.id = p.member_id
      JOIN gyms g ON g.id = m.gym_id
      LEFT JOIN subscriptions s ON s.id = p.subscription_id AND s.member_id = m.id
      LEFT JOIN membership_plans mp ON mp.id = s.plan_id AND mp.gym_id = m.gym_id
      WHERE m.user_id = ${userId} AND m.gym_id = ${session.gymId}
      ORDER BY p.payment_date DESC NULLS LAST, p.id DESC
      LIMIT ${PAYMENT_PAGE_SIZE} OFFSET ${(paymentPage - 1) * PAYMENT_PAGE_SIZE}
    `;
    payments = (Array.isArray(payResult) ? payResult : (payResult as any).rows || []) as PaymentData[];
  } catch (error) {
    historyUnavailable = true;
    console.error("Error al obtener historial de pagos:", error);
  }

  // Evaluar si la cuenta está suspendida o la cuota vencida
  const isSuspended = ["suspended", "inactive"].includes(subscription?.member_status ?? memberStatus ?? "");
  const isDateExpired = !subscription || subscription.payment_status !== "paid";

  const isBlocked = isSuspended || isDateExpired;
  const isFlexible = subscription?.access_mode === "entry_pack" || subscription?.access_mode === "fixed_days";
  const maxEntries = Number(subscription?.max_entries ?? 0);
  const remainingEntries = subscription?.access_mode === "entry_pack" && usedEntries !== null && maxEntries > 0
    ? Math.max(0, maxEntries - usedEntries) : null;

  const totalDays = Math.max(1, Number(subscription?.total_days || 1));
  const remainingDays = Math.max(0, Math.min(totalDays, Number(subscription?.remaining_days || 0)));

  return (
    <div className="min-w-0 max-w-4xl mx-auto space-y-8 p-3 sm:p-6">
      {/* Encabezado */}
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <CreditCard className="w-6 h-6 text-primary" />
          Mi Membresía
        </h1>
        <p className="text-sm text-muted-foreground">
          Estado de tu plan, fechas de vencimiento e historial de pagos
        </p>
      </div>

      {!subscription && !isSuspended && !upcoming && (
        <div className="rounded-xl border border-primary/30 bg-primary/5 p-4 sm:p-5 space-y-3">
          <h2 className="font-semibold">{expiredMembership ? "Renová tu membresía" : "Elegí tu membresía"}</h2>
          <p className="text-sm text-muted-foreground">{directCheckoutEnabled ? (paymentAvailable ? "Elegí una membresía de tu gimnasio y pagala online con Mercado Pago. Se habilitará cuando el pago quede confirmado." : "Explorá los planes disponibles y consultá con la administración para abonar tu membresía.") : "Explorá los planes disponibles y solicitá el que prefieras. Tu gimnasio confirmará la asignación y el pago."}</p>
          <Link href="/miembro/planes" className="inline-flex rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground">Ver planes de mi gimnasio</Link>
        </div>
      )}

      {/* Tarjeta de Estado del Plan */}
      <div className="bg-card text-card-foreground border rounded-xl p-6 shadow-sm space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b pb-6">
          <div>
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              Plan Actual
            </span>
            <h2 className="text-2xl font-bold text-foreground mt-1">
              {subscription?.plan_name || expiredMembership?.plan_name || "Sin membresía vigente"}
            </h2>
            {subscription?.description && (
              <p className="text-sm text-muted-foreground mt-1">
                {subscription.description}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2">
            {isBlocked ? (
              <span className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs font-semibold text-amber-500">
                <AlertTriangle className="w-4 h-4" /> 
                {isSuspended ? "Cuenta suspendida" : subscription?.payment_status === "pending" ? "Pendiente de pago" : expiredMembership ? "Membresía vencida" : "Sin membresía pagada vigente"}
              </span>
            ) : (
              <span className="px-3 py-1 bg-emerald-500/10 text-emerald-600 border border-emerald-500/20 rounded-full text-xs font-semibold flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" /> Al Día
              </span>
            )}
          </div>
        </div>

        {/* Banner de Regularización / Pagar con Mercado Pago */}
        {isBlocked && !isSuspended && !isFlexible && subscription?.payment_status === "pending" && !upcoming && (
          <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex min-w-0 items-start gap-3">
              <div className="shrink-0 rounded-lg bg-amber-500/10 p-3 text-amber-500">
                <Lock className="w-6 h-6" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-foreground">
                  Regularizá tu cuenta para entrenar
                </h4>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  {paymentAvailable ? "Aboná tu cuota mensual para habilitar tu acceso a las rutinas del gimnasio." : "Consultá con la administración para abonar tu cuota en el gimnasio."}
                </p>
              </div>
            </div>

            {/* Componente botón de pago en el cliente */}
            <PayButton
              available={paymentAvailable}
              memberId={subscription?.member_id}
              planId={subscription?.plan_id}
              price={Number(subscription?.price || 0)}
            />
          </div>
        )}

        {!isBlocked && !isFlexible && !upcoming && subscription?.member_id && subscription?.plan_id && Number(subscription?.price || 0) > 0 && (
          <div className="bg-emerald-500/5 border border-emerald-500/20 rounded-xl p-5 flex flex-col md:flex-row items-center justify-between gap-4">
            <div>
              <h4 className="font-bold text-foreground text-sm">
                ¿Querés renovar tu cuota por adelantado?
              </h4>
              <p className="text-xs text-muted-foreground mt-0.5">
                {paymentAvailable ? "Podés generar un nuevo pago ahora y mantener tu membresía al día." : "Consultá con la administración de tu gimnasio para renovar tu cuota por adelantado."}
              </p>
            </div>

            <PayButton
              available={paymentAvailable}
              memberId={subscription.member_id}
              planId={subscription.plan_id}
              price={Number(subscription.price || 0)}
              label="Renovar ahora"
            />
          </div>
        )}

        {subscription?.access_mode === "entry_pack" && (
          <div className="rounded-xl border bg-background p-5 space-y-3">
            <h3 className="font-semibold">Ingresos de tu pack</h3>
            {remainingEntries === null ? (
              <p className="text-sm text-muted-foreground">No se pudo calcular el saldo de ingresos.</p>
            ) : (
              <>
                <p className="text-2xl font-bold text-primary">{remainingEntries} / {maxEntries} ingresos disponibles</p>
                <p className="text-sm text-muted-foreground">{usedEntries} ingreso(s) utilizado(s)</p>
                <div className="h-2 rounded-full bg-muted overflow-hidden">
                  <div className="h-full bg-emerald-500" style={{ width: `${remainingEntries / maxEntries * 100}%` }} />
                </div>
              </>
            )}
          </div>
        )}
        {subscription?.access_mode === "fixed_days" && (
          <div className="rounded-xl border bg-background p-5 space-y-3">
            <h3 className="font-semibold">Vigencia de tu pase</h3>
            <p className="text-2xl font-bold text-primary">{remainingDays} / {totalDays} {totalDays === 1 ? "día" : "días"}</p>
            <p className="text-sm text-muted-foreground">{remainingDays === 1 ? "1 día restante" : `${remainingDays} días restantes`}</p>
            <div className="h-2 rounded-full bg-muted overflow-hidden"><div className="h-full bg-emerald-500" style={{ width: `${remainingDays / totalDays * 100}%` }} /></div>
            <p className="text-xs text-muted-foreground">La vigencia disminuye por días calendario, independientemente de tus asistencias.</p>
          </div>
        )}
        {isFlexible && (
          <p className="text-sm text-muted-foreground">
            Para adquirir otro pase o pack, consultá en recepción. La renovación automática no está habilitada para este tipo de plan.
          </p>
        )}

        {/* Detalles de Fechas */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="flex items-center gap-3 p-4 border rounded-lg bg-background">
            <Calendar className="w-5 h-5 text-muted-foreground" />
            <div>
              <p className="text-xs text-muted-foreground">Fecha de Inicio</p>
              <p className="font-medium text-sm">
                {formatDate(subscription?.start_date ?? expiredMembership?.start_date)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 p-4 border rounded-lg bg-background">
            <Clock className="w-5 h-5 text-muted-foreground" />
            <div>
              <p className="text-xs text-muted-foreground">Fecha de Vencimiento</p>
              <p className="font-medium text-sm">
                {formatDate(subscription?.end_date ?? expiredMembership?.end_date)}
              </p>
            </div>
          </div>
        </div>
      </div>

      {upcoming && (
        <div className="bg-card border rounded-xl p-6 shadow-sm space-y-4">
          <div className="flex flex-wrap justify-between gap-3">
            <h2 className="text-xl font-bold">Próxima membresía</h2>
            <span className="text-sm font-semibold">
              {upcoming.payment_status === "paid" ? "Programada y pagada" : "Programada - Pendiente de pago"}
            </span>
          </div>
          <p className="font-medium">{upcoming.plan_name}</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
            <p>Inicio: {formatDate(upcoming.start_date)}</p>
            <p>Vencimiento: {formatDate(upcoming.end_date)}</p>
            <p>Precio del plan: ${Number(upcoming.price).toLocaleString("es-AR")}</p>
          </div>
          {!isSuspended && upcoming.payment_status === "pending" && upcoming.access_mode !== "entry_pack" && upcoming.access_mode !== "fixed_days" && (
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 rounded-lg border border-amber-500/20 bg-amber-500/5 p-4">
              <p className="text-sm text-muted-foreground">
                {paymentAvailable ? "Tu renovación está pendiente de pago. Podés abonarla en el gimnasio o pagarla ahora con Mercado Pago." : "Tu renovación está pendiente de pago. Consultá con la administración para abonarla en el gimnasio."}
              </p>
              <PayButton
                available={paymentAvailable}
                memberId={upcoming.member_id}
                planId={upcoming.plan_id}
                price={Number(upcoming.price || 0)}
                label="Pagar renovación"
              />
            </div>
          )}
        </div>
      )}

      {/* Historial de Pagos */}
      <section id="historial-pagos" className="min-w-0 scroll-mt-6 rounded-xl border bg-card p-3 text-card-foreground shadow-sm sm:p-6 space-y-4">
        <h3 className="flex items-center gap-2 text-lg font-bold">
          <History className="w-5 h-5 text-primary" /> Historial de Pagos
        </h3>
        {historyUnavailable ? (
          <p className="text-sm text-muted-foreground">No se pudo cargar el historial. Volvé a intentarlo.</p>
        ) : payments.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">No hay registros de pagos.</p>
        ) : (
          <>
            <p className="text-xs text-muted-foreground">Mostrando {(paymentPage - 1) * PAYMENT_PAGE_SIZE + 1}–{(paymentPage - 1) * PAYMENT_PAGE_SIZE + payments.length} de {totalPayments} pagos</p>
            <div className="grid gap-3 lg:hidden">
              {payments.map(p => {
                const badge = formatStatus(p.status);
                return <article key={p.id} className="min-w-0 space-y-3 rounded-xl border bg-background p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="break-words font-semibold">{p.plan_name || "Membresía"}</p>
                      <p className="text-xs text-muted-foreground">{formatArgentinaDateTime(p.payment_date)}</p>
                    </div>
                    <strong className="break-all">{Number(p.amount).toLocaleString("es-AR", { style: "currency", currency: "ARS" })}</strong>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span className="text-muted-foreground">{formatPaymentMethod(p.payment_method)}</span>
                    <span className={`rounded-full border px-2.5 py-1 text-xs font-medium ${badge.className}`}>{badge.text}</span>
                  </div>
                  {["completed", "completado", "paid", "pagado"].includes((p.status ?? "").trim().toLowerCase()) && <div className="flex justify-center border-t pt-2"><PrintReceiptButton payment={p} showLabel /></div>}
                </article>;
              })}
            </div>
            <div className="hidden w-full overflow-x-auto lg:block">
              <table className="w-full text-left text-sm">
                <thead className="border-b bg-muted/50 text-xs uppercase"><tr>{["Fecha", "Plan", "Método", "Monto", "Estado", "Recibo"].map(label => <th key={label} className="px-2 py-3">{label}</th>)}</tr></thead>
                <tbody className="divide-y">{payments.map(p => {
                  const badge = formatStatus(p.status);
                  return <tr key={p.id}>
                    <td className="px-2 py-3">{formatArgentinaDateTime(p.payment_date)}</td>
                    <td className="px-2 py-3">{p.plan_name || "Membresía"}</td>
                    <td className="px-2 py-3">{formatPaymentMethod(p.payment_method)}</td>
                    <td className="px-2 py-3 font-semibold">{Number(p.amount).toLocaleString("es-AR", { style: "currency", currency: "ARS" })}</td>
                    <td className="px-2 py-3"><span className={`rounded-full border px-2 py-1 text-xs ${badge.className}`}>{badge.text}</span></td>
                    <td className="px-2 py-3"><PrintReceiptButton payment={p} /></td>
                  </tr>;
                })}</tbody>
              </table>
            </div>
            {totalPages > 1 && <nav aria-label="Paginación de pagos" className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-sm">
              {paymentPage > 1 ? <Link className="rounded-lg border px-3 py-2 hover:bg-muted" href={`/miembro/membresia?page=${paymentPage - 1}#historial-pagos`}>Anterior</Link> : <span aria-disabled="true" className="rounded-lg border px-3 py-2 opacity-40">Anterior</span>}
              <span className="text-muted-foreground">{paymentPage} de {totalPages}</span>
              {paymentPage < totalPages ? <Link className="rounded-lg border px-3 py-2 hover:bg-muted" href={`/miembro/membresia?page=${paymentPage + 1}#historial-pagos`}>Siguiente</Link> : <span aria-disabled="true" className="rounded-lg border px-3 py-2 opacity-40">Siguiente</span>}
            </nav>}
          </>
        )}
      </section>
    </div>
  );
}
