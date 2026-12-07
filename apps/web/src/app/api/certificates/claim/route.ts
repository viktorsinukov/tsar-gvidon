import { NextResponse } from "next/server";
import { z } from "zod";
import { finishClaim, startClaim } from "@/server/certificates";
import { clientIp, hashIp } from "@/server/crypto";
import { noStore, parseJson } from "@/server/http";
import { currentSession } from "@/server/session";
import { audit } from "@/server/staff";

const Body = z.object({ code: z.string().trim().min(6).max(20), otp: z.string().regex(/^\d{6}$/).optional() }).strict();

/** «Есть код с открытки?»: без otp — SMS на привязанный номер; с otp — сертификат переходит к вам. */
export async function POST(req: Request) {
  const s = await currentSession();
  if (!s) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const { code, otp } = parsed.data;
  if (!otp) {
    const r = await startClaim(s.userId, code);
    if (typeof r === "string") return NextResponse.json({ error: r }, { status: r === "not_found" ? 404 : r === "too_many" ? 429 : 409, headers: noStore });
    return NextResponse.json({ ok: true, sentTo: r.masked }, { headers: noStore });
  }
  const r = await finishClaim(s.userId, code, otp);
  if (r !== true) return NextResponse.json({ error: r }, { status: r === "not_found" ? 404 : 422, headers: noStore });
  await audit(s.userId, "certificate.claim", hashIp(clientIp(req.headers)), {}, { type: "certificate" });
  return NextResponse.json({ ok: true }, { headers: noStore });
}
