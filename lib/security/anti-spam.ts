import { createHmac, randomInt } from "node:crypto";
import { isIP } from "node:net";
import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";

type Action = "register_store" | "merchant_login";
const disposable = new Set(["maildrop.cc", "mailinator.com", "tempmail.com", "10minutemail.com", "guerrillamail.com", "sharklasers.com", "yopmail.com", "trashmail.com", "getnada.com", "dispostable.com"]);
export function isDisposable(email: string) {
  const domain = email.split("@").pop()?.toLowerCase() || "";
  return [...disposable].some(d => domain === d || domain.endsWith(`.${d}`));
}
function unavailable() {
  return NextResponse.json({ error: "Η προστασία της φόρμας δεν είναι προσωρινά διαθέσιμη. Δοκίμασε ξανά." }, { status: 503 });
}
function limited(seconds: number) {
  return NextResponse.json({ error: "Πολλά αιτήματα. Δοκίμασε ξανά αργότερα." }, { status: 429, headers: { "Retry-After": String(seconds) } });
}
async function consume(key: string, seconds: number, max: number) {
  const rows = await prisma.$queryRaw<{ hits: number }[]>`
    INSERT INTO dorokartes_security.rate_limit AS r (key, hits, expires_at)
    VALUES (${key}, 1, now() + ${seconds} * interval '1 second')
    ON CONFLICT (key) DO UPDATE SET
      hits = CASE WHEN r.expires_at <= now() THEN 1 ELSE r.hits + 1 END,
      expires_at = CASE WHEN r.expires_at <= now() THEN EXCLUDED.expires_at ELSE r.expires_at END
    WHERE r.expires_at <= now() OR r.hits < ${max}
    RETURNING hits`;
  return rows.length === 1;
}
export async function protectForm(request: NextRequest, action: Action, email: string, token: unknown) {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  const salt = process.env.ANTISPAM_HASH_SECRET?.trim();
  if (!secret || !salt || salt.length < 32) return unavailable();
  if (typeof token !== "string" || !token || token.length > 2048) {
    return NextResponse.json({ error: "Ολοκλήρωσε τον έλεγχο ασφαλείας." }, { status: 403 });
  }
  try {
    const ip = request.headers.get("x-vercel-forwarded-for")?.trim() || request.headers.get("x-forwarded-for")?.trim() || "";
    if (!isIP(ip)) return unavailable();
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST", body: new URLSearchParams({ secret, response: token, remoteip: ip }),
      signal: AbortSignal.timeout(8000), cache: "no-store",
    });
    if (!response.ok) return unavailable();
    const check = await response.json() as { success?: boolean; hostname?: string; action?: string };
    if (!check.success || !["dorokartes.gr", "www.dorokartes.gr"].includes(check.hostname || "") || check.action !== action) {
      return NextResponse.json({ error: "Ο έλεγχος ασφαλείας απέτυχε. Δοκίμασε ξανά." }, { status: 403 });
    }
    const key = (scope: string, value: string) => createHmac("sha256", salt).update(`${action}:${scope}:${value}`).digest("hex");
    if (randomInt(20) === 0) {
      await prisma.$executeRaw`DELETE FROM dorokartes_security.rate_limit WHERE expires_at < now()`;
    }
    const registration = action === "register_store";
    const ipWindow = registration ? 3600 : 900;
    if (!await consume(key("ip", ip), ipWindow, registration ? 5 : 10)) return limited(ipWindow);
    if (registration) {
      if (!await consume(key("email-day", email), 86400, 1)) return limited(86400);
    } else {
      if (!await consume(key("email-cooldown", email), 120, 1)) return limited(120);
      if (!await consume(key("email-hour", email), 3600, 5)) return limited(3600);
    }
    return null;
  } catch (error) {
    console.error("Dorokartes anti-spam unavailable", error instanceof Error ? error.name : "unknown");
    return unavailable();
  }
}
