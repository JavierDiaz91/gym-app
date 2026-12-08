import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/app/actions";
import { sql } from "@/lib/db";

import {
  isSaaSOrdersEnabled,
  SaaSMercadoPagoError,
} from "@/lib/saas-mercadopago/config";

import {
  createSaaSMercadoPagoOrder,
} from "@/lib/saas-mercadopago/orders";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function respond(
  status: number,
  body: Record<string, unknown>
): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
    },
  });
}

export async function POST(
  request: NextRequest
): Promise<NextResponse> {
  try {
    const session = await getSession();

    if (!session) {
      return respond(401, {
        error: "Sesión inválida.",
      });
    }

    if (
      session.role !== "admin" ||
      session.gymId == null
    ) {
      return respond(403, {
        error: "No autorizado.",
      });
    }

    const gymId = Number(session.gymId);
    const userId = Number(session.id);

    if (
      ![gymId, userId].every(
        (id) =>
          Number.isSafeInteger(id) &&
          id > 0 &&
          id <= 2147483647
      )
    ) {
      return respond(403, {
        error: "Contexto de sesión inválido.",
      });
    }

    const configuredOrigin = new URL(
      process.env.KIVRA_PUBLIC_URL ?? ""
    ).origin;

    if (
      request.headers.get("origin") !== configuredOrigin
    ) {
      return respond(403, {
        error: "Origen de solicitud no autorizado.",
      });
    }

    const body = await request.json().catch(() => null);
    const invoiceId = body?.invoiceId;

    if (
      typeof invoiceId !== "number" ||
      !Number.isSafeInteger(invoiceId) ||
      invoiceId <= 0 ||
      invoiceId > 2147483647
    ) {
      return respond(400, {
        error: "Factura inválida.",
      });
    }

    if (!isSaaSOrdersEnabled()) {
      return respond(403, {
        error: "El pago online no está disponible.",
      });
    }

    const [settings] = await sql`
      SELECT mp_payments_enabled
      FROM public.saas_settings
      WHERE id = 1
    `;

    if (settings?.mp_payments_enabled !== true) {
      return respond(403, {
        error: "Mercado Pago no está habilitado.",
      });
    }

    const result = await createSaaSMercadoPagoOrder({
      invoiceId,
      gymId,
      userId,
    });

    return respond(200, {
      checkoutUrl: result.checkoutUrl,
      checkoutMode: result.checkoutMode,
      orderId: result.orderId,
      reused: result.reused,
    });

  } catch (error) {
    const code =
      error instanceof SaaSMercadoPagoError
        ? error.code
        : "SAAS_CHECKOUT_FAILED";

    console.error("[SAAS CHECKOUT FAILED]", {
      code,
    });

    return respond(503, {
      error:
        "No se pudo iniciar el pago. " +
        "Verificá el estado de tu factura antes de volver a intentar.",
    });
  }
}