import "server-only";

import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { headers } from "next/headers";
import { sql } from "@/lib/db";

const ACCOUNT_LIMIT = 5;
const IP_LIMIT = 100;

function hashIdentity(
  type: "account" | "ip",
  value: string
): string {
  const secret = process.env.SESSION_SECRET;

  if (!secret) {
    throw new Error("SESSION_SECRET no configurado");
  }

  return createHmac("sha256", secret)
    .update(`kivra:login-rate-limit:v1:${type}:${value}`)
    .digest("hex");
}

async function getClientIp(): Promise<string | null> {
  const h = await headers();

  const ip = h
    .get("x-vercel-forwarded-for")
    ?.split(",")[0]
    ?.trim();

  return ip && isIP(ip) ? ip : null;
}

async function reserveAttempt(
  identityHash: string,
  limit: number
): Promise<string | null> {
  const [result] = await sql`
    INSERT INTO public.admin_login_attempts AS a (
      identity_hash,
      failures,
      window_started_at,
      blocked_until
    )
    VALUES (
      ${identityHash},
      1,
      now(),
      NULL
    )
    ON CONFLICT (identity_hash)
    DO UPDATE SET
      failures = CASE
        WHEN a.window_started_at <= now() - interval '15 minutes'
          THEN 1
        ELSE a.failures + 1
      END,

      window_started_at = CASE
        WHEN a.window_started_at <= now() - interval '15 minutes'
          THEN now()
        ELSE a.window_started_at
      END,

      blocked_until = CASE
        WHEN a.window_started_at <= now() - interval '15 minutes'
          THEN NULL
        WHEN a.failures + 1 >= ${limit}
          THEN now() + interval '15 minutes'
        ELSE NULL
      END

    WHERE
      a.blocked_until IS NULL
      OR a.blocked_until <= now()

    RETURNING window_started_at::text AS window_id
  `;

  return result ? String(result.window_id) : null;
}

export async function checkLoginRateLimit(email: string) {
  const accountHash = hashIdentity(
    "account",
    email.trim().toLowerCase()
  );

  const ip = await getClientIp();

  if (ip) {
    const ipHash = hashIdentity("ip", ip);
    const ipWindow = await reserveAttempt(ipHash, IP_LIMIT);

    if (!ipWindow) {
      return {
        allowed: false,
        accountHash,
        windowId: null,
      };
    }
  }

  const windowId = await reserveAttempt(
    accountHash,
    ACCOUNT_LIMIT
  );

  return {
    allowed: windowId !== null,
    accountHash,
    windowId,
  };
}

export async function releaseLoginAttempt(
  accountHash: string,
  windowId: string | null
): Promise<void> {
  if (!windowId) return;

  await sql`
    UPDATE public.admin_login_attempts
    SET
      failures = GREATEST(failures - 1, 0),
      blocked_until = CASE
        WHEN failures - 1 < ${ACCOUNT_LIMIT}
          THEN NULL
        ELSE blocked_until
      END
    WHERE identity_hash = ${accountHash}
      AND window_started_at = ${windowId}::timestamptz
      AND failures > 0
  `;
}