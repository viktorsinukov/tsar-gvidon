import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyCode } from "@/server/auth";
import { clientIp, hashIp } from "@/server/crypto";
import { noStore, parseJson } from "@/server/http";
import { createSession } from "@/server/session";
import { securityEvent } from "@/lib/securityLog";

const Body = z
  .object({
    phone: z.string().min(5).max(32),
    code: z.string().regex(/^\d{6}$/),
    terms: z.boolean().default(false),
    consent: z.boolean().default(false),
  })
  .strict();

const STATUS: Record<string, number> = {
  invalid_phone: 422,
  invalid_code: 401,
  expired: 410,
  too_many_attempts: 429,
  consent_required: 428,
  terms_required: 428,
};

/** Проверить код и войти (новому пользователю нужны условия сервиса и отдельное согласие на обработку ПДн). */
export async function POST(req: Request) {
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const ipHash = hashIp(clientIp(req.headers));
  const result = await verifyCode(parsed.data.phone, parsed.data.code, { terms: parsed.data.terms, personalData: parsed.data.consent }, ipHash);
  if (!result.ok) {
    if (result.error === "invalid_code" || result.error === "too_many_attempts") securityEvent("auth_failed", { ip: clientIp(req.headers), path: "/api/auth/verify", reason: result.error });
    return NextResponse.json({ ok: false, error: result.error }, { status: STATUS[result.error] ?? 400, headers: noStore });
  }
  await createSession(result.userId, { userAgent: req.headers.get("user-agent"), ipHash });
  return NextResponse.json({ ok: true, isNew: result.isNew }, { headers: noStore });
}
