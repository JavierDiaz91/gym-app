
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  CheckCircle2,
  Clock3,
  XCircle,
  ShieldAlert,
  ArrowRight,
  RefreshCw,
  Dumbbell,
} from "lucide-react";

import { getSession } from "@/app/actions";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

type ReturnParams = {
  order_id?: string | string[];
};

type PaymentState =
  | "success"
  | "pending"
  | "rejected"
  | "unknown";

export default async function PaymentReturnPage({
  searchParams,
}: {
  searchParams: Promise<ReturnParams>;
}) {
  const session = await getSession();

  if (!session) {
    redirect("/login");
  }

  if (
    session.role !== "member" &&
    session.role !== "admin"
  ) {
    redirect("/");
  }

  if (!session.gymId) {
    redirect("/");
  }

  const destination =
    session.role === "member"
      ? "/miembro/membresia"
      : "/admin/pagos";

  const params = await searchParams;

  const orderId =
    typeof params.order_id === "string" &&
    /^ORD[A-Z0-9]{1,97}$/.test(params.order_id)
      ? params.order_id
      : null;

  let state: PaymentState = "unknown";
  let amount: number | null = null;
  let planName: string | null = null;

  if (orderId) {
    try {
      const [order] = await sql`
        SELECT
          o.status,
          o.mp_status,
          o.mp_status_detail,
          o.amount,
          o.currency,
          o.payment_id,
          mp.name AS plan_name,
          p.id AS verified_payment_id
        FROM public.mercadopago_orders o

        INNER JOIN public.members m
          ON m.id = o.member_id
          AND m.gym_id = o.gym_id

        INNER JOIN public.gyms g
          ON g.id = o.gym_id

        INNER JOIN public.membership_plans mp
          ON mp.id = o.plan_id
          AND mp.gym_id = o.gym_id

        LEFT JOIN public.payments p
          ON p.id = o.payment_id
          AND p.member_id = o.member_id
          AND p.subscription_id = o.subscription_id
          AND p.amount = o.amount
          AND p.payment_method = 'mercadopago'
          AND p.status = 'completed'

        WHERE o.mp_order_id = ${orderId}
          AND o.gym_id = ${session.gymId}
          AND g.status = 'active'
          AND (
            (
              ${session.role} = 'member'
              AND m.user_id = ${session.id}
            )
            OR
            (
              ${session.role} = 'admin'
              AND public.kivra_gym_module_enabled(
                g.id,
                'payments'::text,
                'admin'::text
              ) = true
            )
          )
        LIMIT 1
      `;

      if (order) {
        const parsedAmount = Number(order.amount);

        if (
          Number.isFinite(parsedAmount) &&
          parsedAmount > 0 &&
          order.currency === "ARS"
        ) {
          amount = parsedAmount;
        }

        planName = String(order.plan_name);

        if (
          order.status === "processed" &&
          order.mp_status === "processed" &&
          order.mp_status_detail === "accredited" &&
          order.verified_payment_id &&
          amount !== null
        ) {
          state = "success";
        } else if (
          order.status === "created" &&
          order.mp_status === "action_required" &&
          order.mp_status_detail === "waiting_retry" &&
          !order.payment_id
        ) {
          state = "rejected";
        } else if (
          ["creating", "created", "settling"].includes(
            String(order.status)
          ) &&
          !order.payment_id
        ) {
          state = "pending";
        }
      }
    } catch {
      console.error("[KIVRA PAYMENT RETURN] Verification failed");
    }
  }

  const configurations = {
    success: {
      icon: CheckCircle2,
      title: "¡Pago realizado con éxito!",
      description:
        "Tu pago fue acreditado correctamente.",
      color: "text-emerald-400",
      iconBackground: "bg-emerald-500/10",
      border: "border-emerald-500/20",
    },
    pending: {
      icon: Clock3,
      title: "Estamos verificando tu pago",
      description:
        "Todavía no tenemos confirmación de la acreditación. No realices otro pago hasta verificar su estado.",
      color: "text-amber-400",
      iconBackground: "bg-amber-500/10",
      border: "border-amber-500/20",
    },
    rejected: {
      icon: XCircle,
      title: "No se pudo completar el pago",
      description:
        "Regresá a tu panel para consultar las opciones de pago disponibles.",
      color: "text-red-400",
      iconBackground: "bg-red-500/10",
      border: "border-red-500/20",
    },
    unknown: {
      icon: ShieldAlert,
      title: "Consultá el estado de tu pago",
      description:
        "No pudimos verificar el resultado de esta operación. Revisá tu historial antes de realizar otro pago.",
      color: "text-slate-400",
      iconBackground: "bg-slate-500/10",
      border: "border-slate-700",
    },
  };

  const config = configurations[state];
  const StatusIcon = config.icon;

  const formattedAmount =
    amount !== null
      ? new Intl.NumberFormat("es-AR", {
          style: "currency",
          currency: "ARS",
        }).format(amount)
      : null;

  return (
    <main className="min-h-dvh bg-[#050914] text-white flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">

        <div className="mb-8 flex items-center justify-center gap-3">
          <div className="rounded-xl border border-cyan-500/20 bg-cyan-500/10 p-3">
            <Dumbbell className="h-6 w-6 text-cyan-400" />
          </div>

          <span className="text-2xl font-bold tracking-tight">
            Kivra
          </span>
        </div>

        <section
          className={`rounded-3xl border ${config.border} bg-[#0D1420] p-6 shadow-2xl sm:p-8`}
        >
          <div className="flex flex-col items-center text-center">

            <div
              className={`mb-6 flex h-20 w-20 items-center justify-center rounded-full ${config.iconBackground}`}
            >
              <StatusIcon
                className={`h-10 w-10 ${config.color}`}
              />
            </div>

            <h1 className="text-2xl font-bold tracking-tight">
              {config.title}
            </h1>

            <p className="mt-3 text-sm leading-relaxed text-slate-400">
              {config.description}
            </p>

          </div>

          {state !== "unknown" &&
            formattedAmount && (
              <div className="mt-7 rounded-2xl border border-slate-800 bg-[#080E19] p-5 text-center">

                <p className="text-xs uppercase tracking-widest text-slate-400">
                  {state === "success"
                    ? "Importe abonado"
                    : "Importe de la operación"}
                </p>

                <p className="mt-2 text-3xl font-bold">
                  {formattedAmount}
                </p>

                {planName && (
                  <p className="mt-2 text-sm text-slate-400">
                    {planName}
                  </p>
                )}

              </div>
            )}

          <div className="mt-7 flex flex-col gap-3">

            {state === "pending" && orderId && (
              <a
                href={`/pagos/retorno?order_id=${encodeURIComponent(orderId)}`}
                className="flex items-center justify-center gap-2 rounded-xl border border-slate-700 px-4 py-3 text-sm font-semibold text-slate-200 transition hover:bg-slate-800"
              >
                <RefreshCw className="h-4 w-4" />
                Actualizar estado
              </a>
            )}

            <Link
              href={destination}
              className="flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3.5 text-sm font-semibold text-white transition hover:bg-emerald-700"
            >
              {session.role === "member"
                ? "Ir a mi membresía"
                : "Ir a pagos"}

              <ArrowRight className="h-4 w-4" />
            </Link>

          </div>
        </section>

        <p className="mt-6 text-center text-xs text-slate-500">
          Kivra · Gestión inteligente de gimnasios
        </p>

      </div>
    </main>
  );
}
