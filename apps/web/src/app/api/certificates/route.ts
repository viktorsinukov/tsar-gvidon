import { NextResponse } from "next/server";
import { z } from "zod";
import { buyCertificate } from "@/server/certificates";
import { cookies } from "next/headers";
import { env } from "@/server/env";
import { paymentProvider, sandboxProvider } from "@/server/pay/provider";
import { clientIp, hashIp } from "@/server/crypto";
import { noStore, parseJson } from "@/server/http";
import { mskToDate } from "@/lib/search";
import { currentSession } from "@/server/session";
import { audit } from "@/server/staff";

const Body = z
  .object({
    amount: z.number().int().min(500).max(200_000), // рубли
    recipientName: z.string().trim().min(1).max(60),
    recipientPhone: z.string().min(5).max(32),
    fromName: z.string().trim().min(1).max(60),
    message: z.string().trim().max(300).default(""),
    emailTo: z.enum(["recipient", "buyer"]),
    email: z.string().trim().email().max(120).nullable(),
    sendAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/).nullable(), // по Москве; null — сразу
    method: z.enum(["card", "sbp"]),
    consent: z.literal(true),
  })
  .strict();

const ERR = { invalid_phone: 422, bad_amount: 422, own_phone: 422, bad_date: 422, payment_unavailable: 503 } as const;

/** Покупка подарочного сертификата (test — оплата сразу; ЮKassa / песочница — ссылка на страницу оплаты). */
export async function POST(req: Request) {
  const s = await currentSession();
  if (!s) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const d = parsed.data;
  const sendAt = d.sendAt ? mskToDate(d.sendAt) : null;
  if (d.sendAt && !sendAt) return NextResponse.json({ error: "bad_date" }, { status: 422, headers: noStore });
  const e2eSandbox = env().E2E === "1" && (await cookies()).get("gv-e2e-pay")?.value === "sandbox";
  const provider = e2eSandbox ? sandboxProvider() : paymentProvider();
  const r = await buyCertificate(s.userId, { amount: d.amount * 100, recipientName: d.recipientName, recipientPhone: d.recipientPhone, fromName: d.fromName, message: d.message, emailTo: d.emailTo, email: d.email, sendAt, method: d.method }, provider);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: ERR[r.error], headers: noStore });
  await audit(s.userId, "certificate.buy", hashIp(clientIp(req.headers)), { amount: d.amount, provider: provider.name }, { type: "certificate", id: r.id });
  return NextResponse.json({ ok: true, code: r.code, confirmationUrl: r.confirmationUrl }, { status: 201, headers: noStore });
}
