import Link from "next/link";
import { TransferButton } from "./TransferButton";
import { SaaSCheckoutButton } from "./SaaSCheckoutButton";
import { redirect } from "next/navigation";
import { getSession } from "@/app/actions";
import { sql } from "@/lib/db";
import {
  getSaaSMercadoPagoConfig,
  isSaaSOrdersEnabled,
  SaaSMercadoPagoError,
} from "@/lib/saas-mercadopago/config";


const money = (v: unknown) => Number(v).toLocaleString("es-AR", { style: "currency", currency: "ARS" });
const date = (v: unknown) => v ? new Date(String(v)).toLocaleDateString("es-AR", { timeZone: "UTC" }) : "—";

export async function SubscriptionView({
  view = "summary",
  page = 1,
  mpOrder,
}: {
  view?: "summary" | "pending" | "bank" | "history";
  page?: number;
  mpOrder?: string;
}) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.role !== "admin" || !session.gymId) redirect("/admin");

  const [returnedOrder] = typeof mpOrder === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(mpOrder)
    ? await sql`
        SELECT o.status, i.status AS invoice_status, i.id AS invoice_id
        FROM public.saas_mp_orders o
        JOIN public.saas_invoices i ON i.id = o.invoice_id AND i.gym_id = o.gym_id
        WHERE o.id = ${mpOrder}::uuid AND o.gym_id = ${session.gymId}
        LIMIT 1
      `
    : [];

  const [gym] = await sql`SELECT name FROM gyms WHERE id = ${session.gymId} LIMIT 1`;
  const [subscription] = await sql`
    SELECT s.status, s.current_period_start, s.current_period_end, s.next_billing_date,
           p.name AS plan_name, COALESCE(s.price_override, p.monthly_price) AS price
    FROM gym_saas_subscriptions s JOIN saas_plans p ON p.id = s.plan_id
    WHERE s.gym_id = ${session.gymId} LIMIT 1
  `;
    const PAGE_SIZE = 5;

  const [counts] = await sql`
    SELECT
      COUNT(*) FILTER (
        WHERE status NOT IN ('pending', 'overdue')
      )::integer AS history_count,
      COUNT(*) FILTER (
        WHERE status = 'paid'
      )::integer AS paid_count
    FROM public.saas_invoices
    WHERE gym_id = ${session.gymId}
  `;

  const historyCount = Number(counts?.history_count ?? 0);
  const paidCount = Number(counts?.paid_count ?? 0);

  const totalPages = Math.max(
    1,
    Math.ceil(historyCount / PAGE_SIZE)
  );

  const currentPage = Math.min(
    totalPages,
    Number.isSafeInteger(page) && page > 0 ? page : 1
  );

  const offset = (currentPage - 1) * PAGE_SIZE;

  const invoices = await sql`
    SELECT
      i.id,
      i.period_start,
      i.period_end,
      i.amount,
      i.status,
      i.due_date,
      i.paid_at,
      EXISTS (
        SELECT 1
        FROM public.saas_transfer_submissions t
        WHERE t.invoice_id = i.id
          AND t.gym_id = i.gym_id
          AND t.status = 'under_review'
      ) AS transfer_pending,
      o.status AS order_status,
      o.mp_status AS order_mp_status,
      o.mp_status_detail AS order_mp_status_detail,
      (o.checkout_url IS NOT NULL AND o.mp_order_id IS NOT NULL) AS order_has_checkout,
      (o.creation_lock_until > NOW()) AS order_locked
    FROM public.saas_invoices i
    LEFT JOIN public.saas_mp_orders o
      ON o.invoice_id = i.id AND o.gym_id = i.gym_id
      AND o.status IN ('creating', 'created', 'settling', 'requires_review', 'processed')
    WHERE i.gym_id = ${session.gymId}
      AND i.status IN ('pending', 'overdue')
    ORDER BY i.created_at DESC, i.id DESC
  `;

  const historyInvoices = view === "history"
    ? await sql`
        SELECT
          i.id,
          i.period_start,
          i.period_end,
          i.amount,
          i.status,
          i.due_date,
          i.paid_at,
          FALSE AS transfer_pending,
          NULL::text AS order_status,
          NULL::text AS order_mp_status,
          NULL::text AS order_mp_status_detail,
          FALSE AS order_has_checkout,
          FALSE AS order_locked,
          CASE
            WHEN (
              SELECT COUNT(*)
              FROM (
                SELECT 1
                FROM public.saas_cash_payments c
                WHERE c.invoice_id = i.id
                  AND c.gym_id = i.gym_id

                UNION ALL

                SELECT 1
                FROM public.saas_mp_payments m
                WHERE m.invoice_id = i.id
                  AND m.gym_id = i.gym_id
                  AND m.provider_status = 'approved'

                UNION ALL

                SELECT 1
                FROM public.saas_transfer_submissions t
                WHERE t.invoice_id = i.id
                  AND t.gym_id = i.gym_id
                  AND t.status = 'approved'
              ) AS registered
            ) > 1 THEN 'conflict'

            WHEN EXISTS (
              SELECT 1
              FROM public.saas_cash_payments c
              WHERE c.invoice_id = i.id
                AND c.gym_id = i.gym_id
            ) THEN 'cash'

            WHEN EXISTS (
              SELECT 1
              FROM public.saas_mp_payments m
              WHERE m.invoice_id = i.id
                AND m.gym_id = i.gym_id
                AND m.provider_status = 'approved'
            ) THEN 'mercadopago'

            WHEN EXISTS (
              SELECT 1
              FROM public.saas_transfer_submissions t
              WHERE t.invoice_id = i.id
                AND t.gym_id = i.gym_id
                AND t.status = 'approved'
            ) THEN 'bank_transfer'

            ELSE NULL
          END AS payment_method
        FROM public.saas_invoices i
        WHERE i.gym_id = ${session.gymId}
          AND i.status NOT IN ('pending', 'overdue')
        ORDER BY
          COALESCE(i.paid_at, i.created_at) DESC,
          i.id DESC
        LIMIT ${PAGE_SIZE}
        OFFSET ${offset}
      `
    : [];

  const [bank] = await sql`SELECT bank_name,bank_account_holder,bank_cbu,bank_alias,mp_payments_enabled,bank_transfers_enabled FROM public.saas_settings WHERE id=1`;
  const ordersEnabled = isSaaSOrdersEnabled();
  let ordersConfigValid = false;

  if (ordersEnabled && bank?.mp_payments_enabled === true) {
    try {
      getSaaSMercadoPagoConfig();
      ordersConfigValid = true;
    } catch (error) {
      console.warn("[SAAS MP UI] Configuration rejected", {
        code: error instanceof SaaSMercadoPagoError
          ? error.code
          : "SAAS_MP_INVALID_CONFIGURATION",
      });
    }
  }

  const mpEnabled =
  bank?.mp_payments_enabled === true &&
  ordersEnabled &&
  ordersConfigValid;
  const bankEnabled = bank?.bank_transfers_enabled === true && Boolean(bank.bank_account_holder && (bank.bank_cbu || bank.bank_alias));
  const open = invoices.filter(i => ["pending", "overdue"].includes(i.status));
  const total = open.reduce((sum, i) => sum + Number(i.amount), 0);
  const statusLabels: Record<string, string> = { active: "Activa", pending: "Pendiente", overdue: "Vencida", cancelled: "Cancelada", suspended: "Suspendida", trial: "En prueba", expired: "Vencida" };
    const visibleInvoices =
    view === "history" ? historyInvoices : open;

  const visibleCount =
    view === "history" ? historyCount : open.length;

  const paymentLabels: Record<string, string> = {
    cash: "Efectivo",
    mercadopago: "Mercado Pago",
    bank_transfer: "Transferencia bancaria",
    conflict: "Pendiente de verificación",
  };
  return <div className="w-full min-w-0 space-y-5 pb-8 sm:space-y-6">
    <header className="rounded-2xl border border-border bg-gradient-to-br from-primary/5 via-card to-card p-5 sm:p-6">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">Kivra SaaS / Facturación</p>
      <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">{view === "pending" ? "Facturas pendientes" : view === "bank" ? "Datos bancarios" : view === "history" ? "Historial y recibos" : "Mi suscripción Kivra"}</h1>
      <p className="mt-1 text-sm text-muted-foreground">Administrá el plan, los pagos y los recibos de {gym?.name || "tu gimnasio"}.</p>
    </header>
    {returnedOrder && <section role="status" className="rounded-xl border border-border bg-card p-4">
      <p className="font-semibold">{returnedOrder.status === "processed" && returnedOrder.invoice_status === "paid" ? "Pago acreditado" : "Estado de tu operación"}</p>
      <p className="mt-1 text-sm text-muted-foreground">{returnedOrder.status === "processed" && returnedOrder.invoice_status === "paid" ? "Tu pago fue confirmado. Ya podés consultar el recibo." : "El retorno de Mercado Pago no confirma la acreditación. Consultá el estado de la factura antes de realizar otro pago."}</p>
      <Link className="mt-3 inline-block text-sm font-semibold text-primary hover:underline" href={returnedOrder.status === "processed" && returnedOrder.invoice_status === "paid" ? `/admin/mi-suscripcion/comprobante/${returnedOrder.invoice_id}` : "/admin/mi-suscripcion/pendientes"}>Consultar {returnedOrder.status === "processed" && returnedOrder.invoice_status === "paid" ? "recibo" : "factura"} →</Link>
    </section>}
    {view === "summary" && <section className="grid gap-4 lg:grid-cols-3">
      <div className="rounded-2xl border border-primary/25 bg-gradient-to-br from-primary/5 via-card to-card p-5 shadow-sm sm:p-6 lg:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-primary">Tu plan actual</p>
          {subscription && <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${subscription.status === "active" ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" : "border-border text-muted-foreground"}`}>{statusLabels[subscription.status] || String(subscription.status)}</span>}
        </div>
        {subscription ? <>
          <h2 className="mt-3 text-2xl font-bold">{subscription.plan_name}</h2>
          <div className="mt-5 grid gap-4 border-t border-border pt-4 sm:grid-cols-2">
            <div><p className="text-xs text-muted-foreground">Precio mensual</p><p className="mt-1 text-xl font-bold tabular-nums">{subscription.price == null ? "A definir" : money(subscription.price)}</p></div>
            <div><p className="text-xs text-muted-foreground">Próximo vencimiento</p><p className="mt-1 text-xl font-semibold">{date(subscription.next_billing_date)}</p></div>
          </div>
          <p className="mt-4 text-xs text-muted-foreground">Período vigente: {date(subscription.current_period_start)} al {date(subscription.current_period_end)}</p>
        </> : <p className="mt-4 text-sm text-muted-foreground">Todavía no hay una suscripción asignada.</p>}
      </div>
      <div className="flex flex-col justify-between rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6">
        <div><p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Saldo pendiente</p><p className="mt-3 text-3xl font-bold tracking-tight tabular-nums">{money(total)}</p><p className="mt-2 text-sm text-muted-foreground">{open.length} {open.length === 1 ? "comprobante pendiente" : "comprobantes pendientes"}</p></div>
        <a href="/admin/mi-suscripcion/pendientes" className="mt-5 text-sm font-semibold text-primary hover:underline">Consultar comprobantes →</a>
      </div>
    </section>}
    {view === "bank" && bankEnabled && <section className="rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold">Datos para transferencia</h2><span className="rounded-full border border-border px-3 py-1 text-xs text-muted-foreground">Acreditación manual</span></div>
      <p className="mt-1 text-sm text-muted-foreground">Transferí a esta cuenta y adjuntá el comprobante desde el cobro correspondiente.</p>
      <dl className="mt-5 grid gap-3 sm:grid-cols-2">{[["Banco",bank.bank_name],["Titular",bank.bank_account_holder],["CBU / CVU",bank.bank_cbu],["Alias",bank.bank_alias]].filter(([,value])=>value).map(([label,value])=><div key={String(label)} className="min-w-0 rounded-xl border border-border bg-muted/30 p-4"><dt className="text-xs text-muted-foreground">{String(label)}</dt><dd className="mt-1 break-all text-sm font-semibold">{String(value)}</dd></div>)}</dl>
    </section>}
    {view === "bank" && !bankEnabled && <p className="rounded-xl border border-border p-5 text-muted-foreground">Las transferencias bancarias no están disponibles.</p>}
    {!mpEnabled && !bankEnabled && open.length > 0 && <p className="rounded-xl border border-border p-4 text-sm text-muted-foreground">No hay medios de pago disponibles por el momento. Contactá a Kivra.</p>}
    {view === "summary" && <section className="grid gap-4 sm:grid-cols-3">{[["Facturas pendientes",String(open.length),"pendientes"],["Datos bancarios",bankEnabled ? "Disponible" : "No disponible","datos-bancarios"],["Historial y recibos",String(paidCount)+" pagos confirmados","historial"]].map(([label,value,slug])=><Link key={slug} href={`/admin/mi-suscripcion/${slug}`} className="rounded-2xl border border-border bg-card p-5 shadow-sm transition-colors hover:border-primary/50 hover:bg-primary/5"><p className="text-sm font-semibold">{label}</p><p className="mt-2 text-xl font-bold">{value}</p><p className="mt-3 text-sm font-medium text-primary">Consultar →</p></Link>)}</section>}
    {(view === "pending" || view === "history") && <section id="comprobantes" className="scroll-mt-6 rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold">Comprobantes e historial de cobros</h2><span className="text-xs text-muted-foreground">{visibleCount} registros</span></div>
      <p className="mt-1 text-sm text-muted-foreground">Consultá tus pagos y descargá los recibos comerciales. No son facturas fiscales.</p>
      {visibleInvoices.length === 0 ? <p className="mt-5 rounded-xl border border-dashed border-border bg-muted/20 px-5 py-10 text-center text-sm text-muted-foreground">Todavía no hay comprobantes disponibles.</p> : <div className="mt-5 space-y-3">
      {[...visibleInvoices].sort((a,b)=>Number(["pending","overdue"].includes(b.status))-Number(["pending","overdue"].includes(a.status))).map(i => {
        const payable = ["pending","overdue"].includes(i.status);
        const reviewing = payable && i.transfer_pending;
        const hasOrder = payable && Boolean(i.order_status);
        const canResume = hasOrder && ordersEnabled && i.order_status === "created" &&
          i.order_has_checkout === true && i.order_locked !== true &&
          (i.order_mp_status === "created" ||
            (i.order_mp_status === "action_required" && i.order_mp_status_detail === "waiting_retry"));
        const label = i.status === "paid" ? "Pagado" : reviewing ? "En revisión" :
          hasOrder ? (canResume ? "Pago iniciado" : "En verificación") :
          i.status === "overdue" ? "Vencido" : i.status === "cancelled" ? "Cancelado" : "Pendiente";
        const tone = i.status === "paid" ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" : payable ? "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400" : "border-border text-muted-foreground";
        return <article key={i.id} className="rounded-xl border border-border bg-background/40 p-3 sm:p-4">
          <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-start">
            <div><div className="flex flex-wrap items-center gap-2"><p className="font-semibold">KIV-{String(i.id).padStart(6,"0")}</p><span className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${tone}`}>{label}</span></div>
              <p className="mt-2 text-xs text-muted-foreground">{i.period_start && i.period_end ? `Período: ${date(i.period_start)} – ${date(i.period_end)}` : "Sin período asociado"}</p>
              {i.status === "paid" && i.paid_at && <p className="mt-1 text-xs text-muted-foreground">Pagado el {date(i.paid_at)}</p>}
              {i.status === "paid" && (
  <p className="mt-1 text-xs text-muted-foreground">
    Medio de pago:{" "}
    <span className="font-medium text-foreground">
      {paymentLabels[String(i.payment_method ?? "")] ??
        "Sin identificar"}
    </span>
  </p>
)}
              {payable && i.due_date && <p className="mt-1 text-xs text-muted-foreground">Vencimiento: {date(i.due_date)}</p>}
            </div>
            <p className="text-xl font-bold tabular-nums sm:text-right">{money(i.amount)}</p>
          </div>
          {reviewing && <p className="mt-3 rounded-lg bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-400">Recibimos tu comprobante. Kivra verificará la acreditación bancaria.</p>}
          {hasOrder && <p className="mt-3 rounded-lg bg-muted p-3 text-xs text-muted-foreground">{canResume && mpEnabled ? "Ya existe una orden de Mercado Pago. Podés continuar el mismo checkout." : "Existe una operación asociada a esta factura. Consultá su estado antes de realizar otro pago."}</p>}
          {i.status !== "cancelled" && <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-2">
            {mpEnabled && payable && !reviewing && (!hasOrder || canResume) && <SaaSCheckoutButton invoiceId={Number(i.id)} resume={canResume} />}
            {bankEnabled && payable && !reviewing && !hasOrder && <TransferButton invoiceId={Number(i.id)} amount={money(i.amount)} />}
            <Link className="inline-flex items-center justify-center rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 text-sm font-semibold text-primary hover:bg-primary/10 sm:ml-auto" href={`/admin/mi-suscripcion/comprobante/${i.id}`}>{i.status === "paid" ? "Ver recibo" : "Ver aviso"}</Link>
          </div>}
        </article>;
      })}</div>}
      {view === "history" && historyCount > 0 && (
  <nav
    aria-label="Paginación del historial"
    className="mt-5 flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between"
  >
    <p className="text-xs text-muted-foreground">
      Mostrando {offset + 1}–
      {Math.min(offset + PAGE_SIZE, historyCount)} de{" "}
      {historyCount} registros
    </p>

    <div className="flex items-center justify-between gap-3">
      {currentPage > 1 ? (
        <Link
          href={`/admin/mi-suscripcion/historial?page=${currentPage - 1}`}
          className="rounded-lg border border-border px-3 py-2 text-sm font-medium hover:bg-muted"
        >
          Anterior
        </Link>
      ) : (
        <span className="rounded-lg border border-border px-3 py-2 text-sm opacity-40">
          Anterior
        </span>
      )}

      <span className="text-xs text-muted-foreground">
        {currentPage} / {totalPages}
      </span>

      {currentPage < totalPages ? (
        <Link
          href={`/admin/mi-suscripcion/historial?page=${currentPage + 1}`}
          className="rounded-lg border border-border px-3 py-2 text-sm font-medium hover:bg-muted"
        >
          Siguiente
        </Link>
      ) : (
        <span className="rounded-lg border border-border px-3 py-2 text-sm opacity-40">
          Siguiente
        </span>
      )}
    </div>
  </nav>
)}
      <p className="mt-4 text-xs text-muted-foreground">Los recibos están disponibles únicamente para pagos confirmados.</p>
    </section>}
  </div>;
}
