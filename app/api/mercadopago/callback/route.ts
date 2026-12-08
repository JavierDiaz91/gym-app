
import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getSession } from "@/app/actions";

import {
  getMercadoPagoOAuthConfig,
  MP_OAUTH_COOKIE_NAME,
} from "@/lib/mercadopago-oauth-config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function redirectToPayments(
  frontendOrigin: string,
  status: "success" | "error",
  message?: string,
  clearCookie = false
) {
  const destination = new URL(
    "/admin/pagos",
    frontendOrigin
  );

  destination.searchParams.set("status", status);

  if (message) {
    destination.searchParams.set("message", message);
  }

  const response = NextResponse.redirect(destination, 303);

  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");

  if (clearCookie) {
    response.cookies.set(MP_OAUTH_COOKIE_NAME, "", {
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    });
  }

  return response;
}

function rejectRequest(status: number) {
  return NextResponse.json(
    {
      success: false,
      error: "OAuth request rejected",
    },
    {
      status,
      headers: {
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
      },
    }
  );
}

export async function GET(request: NextRequest) {
  let config: ReturnType<typeof getMercadoPagoOAuthConfig>;

  try {
    config = getMercadoPagoOAuthConfig();
  } catch {
    return rejectRequest(503);
  }

  // Verificar que el callback llegue al dominio autorizado.
  if (
    request.nextUrl.origin !== config.frontendOrigin ||
    request.nextUrl.pathname !== "/api/mercadopago/callback"
  ) {
    return rejectRequest(400);
  }

  try {
    const session = await getSession();

    if (
      !session ||
      session.role !== "admin" ||
      session.gymId === null
    ) {
      return redirectToPayments(
        config.frontendOrigin,
        "error",
        "unauthorized"
      );
    }

    const cookieStore = await cookies();

    const sessionToken =
      cookieStore.get("session")?.value;

    const browserBinding =
      cookieStore.get(MP_OAUTH_COOKIE_NAME)?.value;

    if (
      !sessionToken ||
      !browserBinding ||
      !/^[A-Za-z0-9_-]{43}$/.test(browserBinding)
    ) {
      return redirectToPayments(
        config.frontendOrigin,
        "error",
        "invalid_browser_binding"
      );
    }

    const params = request.nextUrl.searchParams;

    const code = params.get("code");
    const state = params.get("state");

    if (params.has("error")) {
      return redirectToPayments(
        config.frontendOrigin,
        "error",
        "access_denied"
      );
    }

    if (
      params.getAll("code").length !== 1 ||
      params.getAll("state").length !== 1 ||
      !code ||
      !code.trim() ||
      !state ||
      !/^[A-Za-z0-9_-]{43}$/.test(state)
    ) {
      return redirectToPayments(
        config.frontendOrigin,
        "error",
        "invalid_oauth_response"
      );
    }

    // Comunicacion segura con el backend OAuth.
    const backendResponse = await fetch(
      config.callbackUrl,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${sessionToken}`,
        },
        body: JSON.stringify({
          code,
          state,
          browserBinding,
        }),
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(30000),
      }
    );

    if (!backendResponse.ok) {
      return redirectToPayments(
        config.frontendOrigin,
        "error",
        "oauth_failed"
      );
    }

    const result = await backendResponse.json();

    if (result?.success !== true) {
      return redirectToPayments(
        config.frontendOrigin,
        "error",
        "oauth_failed"
      );
    }

    return redirectToPayments(
      config.frontendOrigin,
      "success",
      undefined,
      true
    );

  } catch (error) {
    console.error(
      "[MP OAUTH FRONTEND CALLBACK]",
      error instanceof Error
        ? error.name
        : "UnknownError"
    );

    return redirectToPayments(
      config.frontendOrigin,
      "error",
      "oauth_failed"
    );
  }
}
