import {
  NextRequest,
  NextResponse,
} from "next/server";

import {
  getSaaSMercadoPagoConfig,
  getSaaSMercadoPagoWebhookSecret,
  SaaSMercadoPagoError,
} from "@/lib/saas-mercadopago/config";

import {
  isValidSaaSMPOrderId,
} from "@/lib/saas-mercadopago/client";

import {
  validateSaaSMPWebhookSignature,
} from "@/lib/saas-mercadopago/webhook-signature";

import {
  settleSaaSMercadoPagoOrder,
} from "@/lib/saas-mercadopago/settlement";

// ======================================================
// Route configuration
// ======================================================

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 16 * 1024;

// ======================================================
// Response helper
// ======================================================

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

// ======================================================
// Validate JSON object
// ======================================================

function isJsonObject(
  value: unknown
): value is Record<string, unknown> {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value)
  );
}

// ======================================================
// Read body with a strict size limit
// ======================================================

async function readWebhookBody(
  request: NextRequest
): Promise<unknown> {
  const contentLength = request.headers.get(
    "content-length"
  );

  if (
    contentLength !== null &&
    (
      !/^[0-9]+$/.test(contentLength) ||
      Number(contentLength) > MAX_BODY_BYTES
    )
  ) {
    throw new SaaSMercadoPagoError(
      "SAAS_MP_WEBHOOK_BODY_TOO_LARGE",
      "El cuerpo de la notificación excede el límite."
    );
  }

  if (!request.body) {
    throw new SaaSMercadoPagoError(
      "SAAS_MP_WEBHOOK_INVALID_BODY",
      "La notificación no contiene datos."
    );
  }

  const reader = request.body.getReader();

  const chunks: Uint8Array[] = [];

  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } =
        await reader.read();

      if (done) {
        break;
      }

      totalBytes += value.byteLength;

      if (totalBytes > MAX_BODY_BYTES) {
        await reader.cancel();

        throw new SaaSMercadoPagoError(
          "SAAS_MP_WEBHOOK_BODY_TOO_LARGE",
          "El cuerpo de la notificación excede el límite."
        );
      }

      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  try {
    const body = Buffer.concat(chunks);

    return JSON.parse(
      body.toString("utf8")
    );
  } catch {
    throw new SaaSMercadoPagoError(
      "SAAS_MP_WEBHOOK_INVALID_BODY",
      "La notificación no contiene JSON válido."
    );
  }
}

// ======================================================
// Mercado Pago Orders webhook
// ======================================================

export async function POST(
  request: NextRequest
): Promise<NextResponse> {
  try {
    // ==================================================
    // Independent webhook activation switch
    // ==================================================

    if (
      process.env
        .KIVRA_SAAS_ORDERS_WEBHOOK_ENABLED !== "true"
    ) {
      return respond(503, {
        ok: false,
        error: "webhook_disabled",
      });
    }

    // ==================================================
    // Validate DEV configuration
    // ==================================================

    const config = getSaaSMercadoPagoConfig();

    const secret =
      getSaaSMercadoPagoWebhookSecret();

    // ==================================================
    // Validate signed query parameters
    // ==================================================

    const queryIds =
      request.nextUrl.searchParams.getAll(
        "data.id"
      );

    const queryTypes =
      request.nextUrl.searchParams.getAll(
        "type"
      );

    if (
      queryIds.length !== 1 ||
      queryTypes.length !== 1 ||
      queryTypes[0] !== "order"
    ) {
      return respond(400, {
        ok: false,
        error: "invalid_notification",
      });
    }

    const rawOrderId = queryIds[0];

    const mpOrderId =
      rawOrderId.toUpperCase();

    if (
      !isValidSaaSMPOrderId(mpOrderId)
    ) {
      return respond(400, {
        ok: false,
        error: "invalid_order_id",
      });
    }

    // ==================================================
    // Authenticate notification before processing
    // ==================================================

    const validSignature =
      validateSaaSMPWebhookSignature({
        signature:
          request.headers.get("x-signature"),

        requestId:
          request.headers.get("x-request-id"),

        dataId: rawOrderId,

        secret,
      });

    if (!validSignature) {
      console.warn(
        "[SAAS MP WEBHOOK] Invalid signature"
      );

      return respond(401, {
        ok: false,
        error: "invalid_signature",
      });
    }

    // ==================================================
    // Validate notification content type
    // ==================================================

    const contentType = (
      request.headers.get("content-type") ?? ""
    )
      .split(";")[0]
      .trim()
      .toLowerCase();

    if (contentType !== "application/json") {
      return respond(415, {
        ok: false,
        error: "unsupported_content_type",
      });
    }

    // ==================================================
    // Read authenticated notification body
    // ==================================================

    const body = await readWebhookBody(request);

    if (
      !isJsonObject(body) ||
      !isJsonObject(body.data)
    ) {
      return respond(400, {
        ok: false,
        error: "invalid_notification_body",
      });
    }

    // ==================================================
    // Validate topic and resource identity
    // ==================================================

    if (
      body.type !== "order" ||
      typeof body.data.id !== "string" ||
      body.data.id.toUpperCase() !== mpOrderId
    ) {
      return respond(400, {
        ok: false,
        error: "notification_context_mismatch",
      });
    }

    // ==================================================
    // Reject explicit production notifications
    // ==================================================

    if (body.live_mode !== false) {
      return respond(403, {
        ok: false,
        error: "invalid_notification_mode",
      });
    }

    // ==================================================
    // Validate expected seller and application
    // ==================================================

    if (
      String(body.user_id ?? "") !==
        config.sellerId ||
      String(body.application_id ?? "") !==
        config.applicationId
    ) {
      return respond(403, {
        ok: false,
        error: "notification_account_mismatch",
      });
    }

    // ==================================================
    // Never trust payment status from webhook body.
    // Settlement retrieves authoritative remote data.
    // ==================================================

    const result =
      await settleSaaSMercadoPagoOrder(
        mpOrderId
      );

    console.info(
      "[SAAS MP WEBHOOK PROCESSED]",
      {
        mpOrderId,
        status: result.status,
      }
    );

    // ==================================================
    // Retry failed financial settlements
    // ==================================================

    if (
      result.status === "requires_review" &&
      result.errorCode ===
        "SAAS_MP_SETTLEMENT_FAILED"
    ) {
      return respond(503, {
        ok: false,
        error: "settlement_retry_required",
      });
    }

    // ==================================================
    // Acknowledge handled notification
    // ==================================================

    return respond(200, {
      ok: true,
    });

  } catch (error) {
    if (
      error instanceof SaaSMercadoPagoError
    ) {
      if (
        error.code ===
        "SAAS_MP_WEBHOOK_BODY_TOO_LARGE"
      ) {
        return respond(413, {
          ok: false,
          error: "payload_too_large",
        });
      }

      if (
        error.code ===
        "SAAS_MP_WEBHOOK_INVALID_BODY"
      ) {
        return respond(400, {
          ok: false,
          error: "invalid_json",
        });
      }
    }

    // Do not expose credentials, SQL errors,
    // provider responses or personal information.

    console.error(
      "[SAAS MP WEBHOOK] Processing failed",
      {
        code:
          error instanceof SaaSMercadoPagoError
            ? error.code
            : "SAAS_MP_WEBHOOK_INTERNAL_ERROR",
      }
    );

    return respond(503, {
      ok: false,
      error: "notification_processing_failed",
    });
  }
}