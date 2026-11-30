import "server-only";

import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { headers } from "next/headers";
import { sql } from "@/lib/db";

const IP_LIMIT = 3;
const IP_WINDOW_SECONDS = 900;

const GLOBAL_LIMIT = 20;
const GLOBAL_WINDOW_SECONDS = 3600;

function hashIdentity(
  type: "ip" | "global",
  value: string
): string {
  const secret = process.env.SESSION_SECRET;

  if (!secret) {
    throw new Error("SESSION_SECRET no configurado");
  }

  return createHmac("sha256", secret)
    .update(`kivra:contact-rate-limit:v1:${type}:${value}`)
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
  limit: number,
  windowSeconds: number
): Promise<boolean> {
  const [result] = await sql`
    INSERT INTO public.contact_rate_limits AS r (
      identity_hash,
      attempts,
      window_started_at
    )
    VALUES (
      ${identityHash},
      1,
      now()
    )
    ON CONFLICT (identity_hash)
    DO UPDATE SET
      attempts = CASE
        WHEN r.window_started_at <=
          now() - (${windowSeconds}::integer * interval '1 second')
        THEN 1
        ELSE r.attempts + 1
      END,

      window_started_at = CASE
        WHEN r.window_started_at <=
          now() - (${windowSeconds}::integer * interval '1 second')
        THEN now()
        ELSE r.window_started_at
      END

    WHERE
      r.window_started_at <=
        now() - (${windowSeconds}::integer * interval '1 second')
      OR r.attempts < ${limit}

    RETURNING identity_hash
  `;

  return Boolean(result);
}

export async function checkContactRateLimit(): Promise<boolean> {
  const ip = await getClientIp();

  if (ip) {
    const ipAllowed = await reserveAttempt(
      hashIdentity("ip", ip),
      IP_LIMIT,
      IP_WINDOW_SECONDS
    );

    if (!ipAllowed) {
      return false;
    }
  }

  return reserveAttempt(
    hashIdentity("global", "contact"),
    GLOBAL_LIMIT,
    GLOBAL_WINDOW_SECONDS
  );
}