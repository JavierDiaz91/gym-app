import { FirstMembership } from "@/components/member/first-membership";
import {
  getSession,
  getMemberPaymentAvailabilityAction,
} from "@/app/actions";
import { redirect } from "next/navigation";
import { sql } from "@/lib/db";
import Link from "next/link";
import { 
  Calendar, 
  CreditCard, 
  Activity, 
  ArrowRight, 
  CheckCircle2, 
  AlertTriangle,
  User,
  Clock,
  Dumbbell,
  Play,
  Flame,
  Zap,
  Check,
  Lock
} from "lucide-react";
import { MemberCredential } from "@/components/member/member-credential";

export const dynamic = "force-dynamic";
export const revalidate = 0;

interface MemberDashboardData {
  id: number;
  first_name: string;
  last_name: string;
  start_date: string | null;
  end_date: string | null;
  sub_status: string | null;
  payment_status: string | null;
  member_status: string | null;
  plan_name: string | null;
  routine_id: number | null;
  expired_plan_name: string | null;
  expired_end_date: string | null;
  remaining_days: number | null;
  total_days: number | null;
}

interface RoutineData {
  id: number;
  name: string;
  description: string | null;
  completedToday?: boolean;
}

interface PageProps {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

export default async function MiembroDashboardPage({ searchParams }: PageProps) {
  const session = await getSession();
  if (!session || session.role !== "member" || session.gymId == null) redirect("/login");

  const userId = session.id;
  const [trainingAccess] = await sql`SELECT public.kivra_gym_module_enabled(${session.gymId}::integer, 'training', 'member') AS enabled`;
  const trainingEnabled = trainingAccess?.enabled === true;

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
    const directCheckoutEnabled =
  process.env.KIVRA_MEMBER_DIRECT_CHECKOUT_ENABLED === "true";

const paymentAvailable = directCheckoutEnabled
  ? (await getMemberPaymentAvailabilityAction()).available
  : false;

return (
  <FirstMembership
    name={String(firstMembership[0].first_name)}
    gymName={String(firstMembership[0].gym_name)}
    dashboard
    trainingEnabled={trainingEnabled}
    directCheckout={directCheckoutEnabled}
    paymentAvailable={paymentAvailable}
  />
  );
}
  // El estado de pagos se sincroniza exclusivamente por webhook de Mercado Pago.
  await searchParams;

  let memberData: MemberDashboardData | null = null;
  let assignedRoutines: RoutineData[] = [];
  let assignedPlans: { id: number; title: string; weeks: number }[] = [];

  try {
    // 1. Obtener datos del miembro y su suscripción más reciente
    const result = await sql`
      SELECT 
        m.id,
        m.first_name,
        m.last_name,
        m.status AS member_status,
        m.routine_id,
        s.start_date,
        s.end_date,
        (s.end_date::date - public.kivra_today()) AS remaining_days,
        (s.end_date::date - s.start_date::date) AS total_days,
        s.status AS sub_status,
        s.payment_status,
        mp.name AS plan_name,
        previous.plan_name AS expired_plan_name,
        previous.end_date AS expired_end_date
      FROM members m
      LEFT JOIN LATERAL (
        SELECT sub.start_date, sub.end_date, sub.status, sub.payment_status, sub.plan_id
        FROM subscriptions sub
        WHERE sub.member_id = m.id
          AND sub.status IN ('active', 'scheduled')
          AND sub.start_date <= public.kivra_today()
          AND sub.end_date > public.kivra_today()
        ORDER BY CASE WHEN sub.payment_status = 'paid' THEN 0 ELSE 1 END,
                 sub.start_date DESC, sub.id DESC
        LIMIT 1
      ) s ON TRUE
      LEFT JOIN membership_plans mp ON s.plan_id = mp.id AND mp.gym_id = m.gym_id
      LEFT JOIN LATERAL (
        SELECT p.name AS plan_name, sub.end_date
        FROM subscriptions sub
        JOIN membership_plans p ON p.id = sub.plan_id AND p.gym_id = m.gym_id
        WHERE sub.member_id = m.id AND sub.payment_status = 'paid'
          AND sub.status IN ('active', 'scheduled', 'expired')
          AND sub.end_date <= public.kivra_today()
        ORDER BY sub.end_date DESC, sub.id DESC LIMIT 1
      ) previous ON s.plan_id IS NULL
      WHERE m.user_id = ${userId}
        AND m.gym_id = ${session.gymId}
      LIMIT 1
    `;

    const rows = Array.isArray(result) ? result : (result as any).rows || [];
    memberData = (rows[0] as MemberDashboardData) || null;

    // 2. Si se encontró el miembro, obtenemos las rutinas y entrenamientos completados HOY
    if (memberData && trainingEnabled) {
      const planRows = await sql`
        SELECT mtp.id, COALESCE(tp.title, 'Plan de entrenamiento') AS title,
               COALESCE(tp.duration_weeks, jsonb_array_length(mtp.snapshot_jsonb->'days')) AS weeks
        FROM member_training_plans mtp
        LEFT JOIN training_plans tp ON tp.id = mtp.source_plan_id AND tp.gym_id = mtp.gym_id
        WHERE mtp.member_id = ${memberData.id} AND mtp.gym_id = ${session.gymId}
          AND mtp.status = 'active'
        ORDER BY mtp.assigned_at DESC, mtp.id DESC
      `;
      assignedPlans = planRows.map((p) => ({ id: Number(p.id), title: String(p.title), weeks: Number(p.weeks) }));
      const [routineResult, completedTodayLogs] = await Promise.all([
        sql`
          SELECT r.id, COALESCE(r.title, 'Rutina Asignada') as name, r.notes as description
          FROM routines r
          INNER JOIN member_routines mr ON mr.routine_id = r.id
          WHERE mr.member_id = ${memberData.id}
          
          UNION

          SELECT r.id, COALESCE(r.title, 'Rutina Asignada') as name, r.notes as description
          FROM routines r
          WHERE r.id = ${memberData.routine_id || -1}
        `,
        sql`
          SELECT DISTINCT routine_id 
          FROM workout_logs 
          WHERE member_id = ${memberData.id} 
            AND (
  completed_at AT TIME ZONE 'UTC'
    AT TIME ZONE 'America/Argentina/Buenos_Aires'
)::date = public.kivra_today()
        `.catch((err) => {
          console.error("Error al consultar logs:", err);
          return [];
        })
      ]);

      const routineRows = Array.isArray(routineResult) ? routineResult : (routineResult as any).rows || [];
      const completedRows = Array.isArray(completedTodayLogs) ? completedTodayLogs : (completedTodayLogs as any).rows || [];
      
      const completedRoutineIds = new Set(completedRows.map((c: any) => c.routine_id));

      assignedRoutines = routineRows.map((raw: any) => {
        let cleanDescription = "Ingresá para ver las series, repeticiones y descansos asignados.";

        if (typeof raw.description === "string" && raw.description.trim()) {
          if (!raw.description.trim().startsWith("[")) {
            cleanDescription = raw.description;
          } else {
            try {
              const parsed = JSON.parse(raw.description);
              if (Array.isArray(parsed) && parsed.length > 0) {
                cleanDescription = `Incluye ${parsed.length} ${parsed.length === 1 ? "ejercicio" : "ejercicios"} configurados.`;
              }
            } catch (e) {
              // Si falla el parseo se mantiene la descripción por defecto
            }
          }
        }

        return {
          id: raw.id,
          name: raw.name,
          description: cleanDescription,
          completedToday: completedRoutineIds.has(raw.id),
        };
      });
    }
  } catch (error) {
    console.error("Error al obtener datos del dashboard del miembro:", error);
  }

  // Evaluación del estado real de la membresía
  const isSuspended = 
    memberData?.sub_status === "suspended" || 
    memberData?.sub_status === "inactive" ||
    (memberData as any)?.member_status === "suspended" ||
    (memberData as any)?.member_status === "inactive";
  
  const daysRemaining = Math.max(0, Number(memberData?.remaining_days ?? 0));
  const isExpired = !memberData?.end_date || daysRemaining <= 0;
  const totalDays = Math.max(1, Number(memberData?.total_days ?? 1));
  const remainingPercent = Math.max(0, Math.min(100, daysRemaining / totalDays * 100));

  // La suscripción está totalmente activa sólo si no está vencida Y su estado no es suspended/inactive
  const isFullyActive = !isExpired && !isSuspended && ["active", "scheduled"].includes(memberData?.sub_status || "") && memberData?.payment_status === "paid";

  const hasExpiredMembership = Boolean(memberData?.expired_end_date);
  const paymentAvailable = !isFullyActive && !isSuspended && Boolean(memberData)
    ? (await getMemberPaymentAvailabilityAction()).available
    : false;
  const canPayOnline = paymentAvailable && (
    memberData?.payment_status === "pending" ||
    process.env.KIVRA_MEMBER_DIRECT_CHECKOUT_ENABLED === "true"
  );

  return (
    <div className="max-w-5xl mx-auto space-y-8 p-6">
      {/* Saludo y bienvenida */}
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-foreground">
          ¡Hola, {memberData?.first_name || "Atleta"}! 👋
        </h1>
        <p className="text-muted-foreground mt-1">
          Bienvenido a tu panel general de Kivra.
        </p>
      </div>

      {/* Tarjetas de Resumen Rápido */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        
        {/* 1. Estado del Plan */}
        <div className="bg-card text-card-foreground border rounded-xl p-6 shadow-sm flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <span className="block text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Suscripción
            </span>
            <h3 className="text-xl font-bold text-foreground">
              {memberData?.plan_name || memberData?.expired_plan_name || "Sin Plan Asignado"}
            </h3>
            <div className="flex flex-wrap">
            {isFullyActive ? (
              <span className="inline-flex max-w-full items-center gap-1.5 self-start whitespace-nowrap px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-600 border border-emerald-500/20">
                <CheckCircle2 className="w-3.5 h-3.5" /> Activa
              </span>
            ) : memberData?.payment_status === "pending" ? (
              <span className="inline-flex max-w-full items-center gap-1.5 self-start whitespace-nowrap px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-500/10 text-amber-600 border border-amber-500/20">
                <AlertTriangle className="w-3.5 h-3.5" /> Pendiente de pago
              </span>
            ) : isSuspended ? (
              <span className="inline-flex max-w-full items-center gap-1.5 self-start whitespace-nowrap px-2.5 py-0.5 rounded-full text-xs font-medium bg-red-500/10 text-red-500 border border-red-500/20">
                <AlertTriangle className="w-3.5 h-3.5" /> Suspendida
              </span>
            ) : (
              <span className="inline-flex max-w-full items-center gap-1.5 self-start whitespace-nowrap px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-500/10 text-amber-600 border border-amber-500/20">
                <AlertTriangle className="w-3.5 h-3.5" /> {hasExpiredMembership ? "Vencida" : "Sin membresía vigente"}
              </span>
            )}
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">
              {isFullyActive
                ? "Tenés acceso completo a las instalaciones"
                : isSuspended ? "Consultá con la administración de tu gimnasio." : !canPayOnline ? "Consultá con la administración para regularizar tu membresía." : memberData?.payment_status === "pending" ? "Tenés una cuota pendiente. Pagala para activar tu membresía." : "Elegí un plan para activar tu membresía."}
            </p>
          </div>

          <Link 
            href="/miembro/membresia"
            className="inline-flex items-center gap-2 text-xs font-semibold text-primary hover:underline pt-2"
          >
            Ver estado completo <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {/* 2. Días Restantes */}
        <div className="bg-card text-card-foreground border rounded-xl p-6 shadow-sm flex flex-col justify-between space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Vencimiento
            </span>
            <Clock className="w-4 h-4 text-muted-foreground" />
          </div>

          <div>
            <div className="flex items-baseline gap-2">
              <span className="text-4xl font-extrabold text-foreground">
                {isSuspended || isExpired ? 0 : daysRemaining}
              </span>
              <span className="text-sm font-medium text-muted-foreground">
                {(!isSuspended && !isExpired && daysRemaining === 1) ? "día restante" : "días restantes"}
              </span>
            </div>
            <p className="text-xs text-muted-foreground mt-2">
              {memberData?.end_date 
                ? `Vence el ${new Date(memberData.end_date).toLocaleDateString("es-AR", { timeZone: "UTC" })}`
                : memberData?.expired_end_date
                  ? `Venció el ${new Date(memberData.expired_end_date).toLocaleDateString("es-AR", { timeZone: "UTC" })}`
                  : "Sin fecha registrada"}
            </p>
          </div>

          <div className="w-full bg-muted rounded-full h-1.5 overflow-hidden">
            <div 
              className={`h-full ${
                isSuspended || isExpired 
                  ? 'bg-red-500' 
                  : remainingPercent > 20 
                    ? 'bg-emerald-500' 
                    : 'bg-amber-500'
              }`}
              style={{ width: `${isSuspended || isExpired ? 0 : remainingPercent}%` }}
            />
          </div>
        </div>

        {/* 3. Perfil y Accesos */}
        <div className="bg-card text-card-foreground border rounded-xl p-6 shadow-sm flex flex-col justify-between space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Mi Cuenta
            </span>
            <User className="w-4 h-4 text-muted-foreground" />
          </div>

          <div>
            <h3 className="text-base font-bold text-foreground">
              {memberData?.first_name} {memberData?.last_name}
            </h3>
            <p className="text-xs text-muted-foreground mt-1">
              Mantené actualizados tus datos de contacto y salud.
            </p>
          </div>

          <Link
            href="/miembro/perfil"
            className="inline-flex items-center justify-center gap-2 w-full px-4 py-2 text-xs font-medium border border-border bg-muted/50 hover:bg-muted text-foreground rounded-lg transition-colors"
          >
            Gestionar Perfil
          </Link>
        </div>

      </div>
{/* Credencial personal de ingreso */}
{memberData && (
  <MemberCredential
    gymId={Number(session.gymId)}
    memberId={Number(memberData.id)}
    memberName={`${memberData.first_name} ${memberData.last_name}`}
  />
)}

      {/* Tarjeta de Rutinas Asignadas */}
      {trainingEnabled && (
      <div className="bg-card text-card-foreground border rounded-xl p-6 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 font-semibold text-sm">
            <Dumbbell className="w-5 h-5 text-primary" />
            <span>Mis Rutinas de Entrenamiento</span>
          </div>
          {isFullyActive && assignedRoutines.length > 0 && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-primary/10 text-primary border border-primary/20">
              {assignedRoutines.length} {assignedRoutines.length === 1 ? "Rutina Asignada" : "Rutinas Asignadas"}
            </span>
          )}
        </div>

        {!isFullyActive ? (
          /* Bloqueo por cuenta suspendida o vencida */
          <div className="rounded-xl border border-red-500/20 bg-red-500/5 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex min-w-0 items-start gap-3">
              <div className="shrink-0 rounded-lg bg-red-500/10 p-2.5 text-red-500">
                <Lock className="h-5 w-5" />
              </div>
              <div className="min-w-0 space-y-1 text-left">
                <h4 className="text-sm font-bold leading-snug text-foreground">Acceso bloqueado a las rutinas</h4>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {canPayOnline ? "Regularizá tu membresía para visualizar los planes de entrenamiento." : "Consultá con la administración de tu gimnasio para recuperar el acceso a tus rutinas."}
                </p>
              </div>
            </div>
            <Link
              href="/miembro/membresia"
              className="inline-flex w-full shrink-0 items-center justify-center rounded-lg bg-red-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-red-700 sm:w-auto whitespace-nowrap"
            >
              {canPayOnline ? (hasExpiredMembership ? "Renovar membresía" : "Pagar Cuota") : "Consultar membresía"}
            </Link>
          </div>
        ) : assignedPlans.length > 0 || assignedRoutines.length > 0 ? (
          <div className="space-y-3 pt-1">
            {assignedPlans.map((plan) => (
              <div key={`plan-${plan.id}`} className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl bg-muted/20 border border-border">
                <div>
                  <span className="text-xs text-primary font-semibold">Plan multisemana</span>
                  <h3 className="font-bold text-foreground">{plan.title}</h3>
                  <p className="text-xs text-muted-foreground">{plan.weeks} semanas de entrenamiento</p>
                </div>
                <Link href={`/miembro/rutina?plan=${plan.id}`} className="inline-flex items-center justify-center px-5 py-2.5 text-xs font-semibold bg-primary text-primary-foreground rounded-lg">
                  Ver mi plan
                </Link>
              </div>
            ))}
            {assignedRoutines.map((routine) => {
              const nameLower = routine.name.toLowerCase();
              const isWarmup = nameLower.includes("calor") || nameLower.includes("entrada") || nameLower.includes("calentamiento");

              return (
                <div 
                  key={routine.id} 
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl bg-muted/20 border border-border hover:border-primary/40 transition-colors"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider ${
                        isWarmup 
                          ? "bg-amber-500/10 text-amber-600 border border-amber-500/20" 
                          : "bg-primary/10 text-primary border border-primary/20"
                      }`}>
                        {isWarmup ? <Flame className="w-3 h-3" /> : <Zap className="w-3 h-3" />}
                        {isWarmup ? "Entrada en calor" : "Rutina Principal"}
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-foreground">
                      {routine.name}
                    </h3>
                    <p className="text-xs text-muted-foreground max-w-xl">
                      {routine.description}
                    </p>
                  </div>

                  {routine.completedToday ? (
                    <Link
                      href={`/miembro/rutina?id=${routine.id}`}
                      className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold text-emerald-600 bg-emerald-500/10 border border-emerald-500/30 rounded-lg hover:bg-emerald-500/20 transition-colors whitespace-nowrap shadow-sm"
                    >
                      <Check className="w-3.5 h-3.5 text-emerald-600" /> Realizada
                    </Link>
                  ) : (
                    <Link
                      href={`/miembro/rutina?id=${routine.id}`}
                      className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold text-primary-foreground bg-primary rounded-lg hover:opacity-90 transition-opacity whitespace-nowrap shadow-sm"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" /> Iniciar Rutina
                    </Link>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="py-4 text-center sm:text-left">
            <p className="text-sm font-medium text-foreground">Sin rutina asignada</p>
            <p className="text-xs text-muted-foreground mt-1">
              Aún no tenés una rutina de entrenamiento activa. Consultá con tu entrenador para que te asigne un plan en lote o personalizado.
            </p>
          </div>
        )}
      </div>

      )}

      {/* Banner promocional / Aviso del Gimnasio */}
      <div className="bg-muted/40 border border-border rounded-xl p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="p-3 bg-primary/10 rounded-lg text-primary">
            <Activity className="w-6 h-6" />
          </div>
          <div>
            <h4 className="font-semibold text-foreground text-sm">
              ¿Querés registrar un nuevo pago o consultar tu historial?
            </h4>
            <p className="text-xs text-muted-foreground">
              Revisá las transacciones anteriores y el desglose de tu membresía.
            </p>
          </div>
        </div>
        <Link
          href="/miembro/membresia"
          className="px-4 py-2 text-xs font-semibold border rounded-lg hover:bg-muted transition-colors whitespace-nowrap"
        >
          Ir a Membresía
        </Link>
      </div>
    </div>
  );
}
