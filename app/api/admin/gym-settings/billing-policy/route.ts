import { NextResponse } from "next/server";
import { getSession } from "@/app/actions";
import { sql } from "@/lib/db";
import { DEFAULT_BILLING_POLICY, validateBillingPolicy, type BillingPolicy } from "@/lib/gym-billing-policy";

export const dynamic = "force-dynamic";

function response(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}
function enabled() { return process.env.ENABLE_GYM_BILLING_POLICY_DRAFTS === "true"; }
async function authorized() {
  const session = await getSession();
  if (!session || session.role !== "admin" || !Number.isSafeInteger(session.gymId) || !session.gymId || session.gymId <= 0) return null;
  const [gym] = await sql`
    SELECT id FROM public.gyms WHERE id = ${session.gymId}
    AND status = 'active' AND public.kivra_gym_module_enabled(id, 'settings', 'admin')
    AND public.kivra_gym_module_enabled(id, 'payments', 'admin')
    AND public.kivra_gym_module_enabled(id, 'memberships', 'admin')
  `;
  return gym ? { gymId: session.gymId, userId: session.id, sessionVersion: session.sessionVersion } : null;
}
function readRow(row: Record<string, unknown>): BillingPolicy {
  return validateBillingPolicy({
    billingMode: row.billing_mode, dueDay: Number(row.due_day), graceDays: Number(row.grace_days),
    surchargeMode: row.surcharge_mode, surchargeCents: Number(row.surcharge_cents),
    rateBasisPoints: Number(row.rate_basis_points), capCents: Number(row.cap_cents),
  });
}

export async function GET() {
  if (!enabled()) return response({ success: false, error: "Función no habilitada." }, 404);
  try {
    const session = await authorized();
    if (!session) return response({ success: false, error: "Acceso denegado." }, 403);
    const [row] = await sql`
      SELECT * FROM public.gym_billing_policy_drafts WHERE gym_id = ${session.gymId}
      ORDER BY revision DESC LIMIT 1
    `;
    return response({ success: true, data: row
      ? { policy: readRow(row), revision: Number(row.revision), updatedAt: row.created_at }
      : { policy: DEFAULT_BILLING_POLICY, revision: 0, updatedAt: null } });
  } catch (error) {
    console.error("[gym-billing-policy][GET]", error);
    return response({ success: false, error: "No se pudo cargar el borrador de facturación." }, 500);
  }
}

export async function PUT(request: Request) {
  if (!enabled()) return response({ success: false, error: "Función no habilitada." }, 404);
  if (request.headers.get("origin") !== new URL(request.url).origin)
    return response({ success: false, error: "Origen inválido." }, 403);
  try {
    const session = await authorized();
    if (!session) return response({ success: false, error: "Acceso denegado." }, 403);
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body) || !Number.isSafeInteger(body.revision) || body.revision < 0 || body.revision >= 2147483647)
      return response({ success: false, error: "Versión inválida." }, 400);
    let p: BillingPolicy;
    try { p = validateBillingPolicy(body.policy); }
    catch (error) { return response({ success: false, error: error instanceof Error ? error.message : "Política inválida." }, 400); }

    // Recheck authorization in the write, only write the authenticated tenant.
    // Same-revision concurrent inserts are rejected by the primary key.
    const [row] = await sql`
      INSERT INTO public.gym_billing_policy_drafts
        (gym_id, revision, billing_mode, due_day, grace_days, surcharge_mode,
          surcharge_cents, rate_basis_points, cap_cents, created_by)
      SELECT g.id, ${body.revision + 1}::integer, ${p.billingMode}, ${p.dueDay}, ${p.graceDays},
        ${p.surchargeMode}, ${p.surchargeCents}, ${p.rateBasisPoints}, ${p.capCents}, u.id
      FROM public.gyms g JOIN public.users u ON u.gym_id = g.id
      WHERE g.id = ${session.gymId} AND g.status = 'active'
        AND u.id = ${session.userId} AND u.role = 'admin' AND u.session_version = ${session.sessionVersion}
        AND public.kivra_gym_module_enabled(g.id, 'settings', 'admin')
        AND public.kivra_gym_module_enabled(g.id, 'payments', 'admin')
        AND public.kivra_gym_module_enabled(g.id, 'memberships', 'admin')
        AND COALESCE((SELECT max(revision) FROM public.gym_billing_policy_drafts WHERE gym_id = g.id), 0) = ${body.revision}
      ON CONFLICT (gym_id, revision) DO NOTHING
      RETURNING *
    `;
    if (!row) return response({ success: false, error: "El borrador cambió o los permisos ya no están vigentes. Recargá antes de guardar." }, 409);
    return response({ success: true, data: { policy: readRow(row), revision: Number(row.revision), updatedAt: row.created_at } });
  } catch (error) {
    console.error("[gym-billing-policy][PUT]", error);
    return response({ success: false, error: "No se pudo guardar el borrador de facturación." }, 500);
  }
}
