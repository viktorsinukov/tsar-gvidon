import { NextResponse } from "next/server";
import { z } from "zod";
import { cookies } from "next/headers";
import { acceptOffer, rejectOffer } from "@/server/bathers";
import { env } from "@/server/env";
import { paymentProvider, sandboxProvider } from "@/server/pay/provider";
import { noStore, parseJson } from "@/server/http";
import { currentSession } from "@/server/session";

const Body = z.discriminatedUnion("action", [z.object({ action: z.literal("accept"), method: z.enum(["card", "sbp"]).default("card"), consent: z.literal(true) }).strict(), z.object({ action: z.literal("reject") }).strict()]);

/** Клиент выбирает мастера (с оплатой; при ЮKassa — ссылка на страницу оплаты) или отклоняет предложение (прототип 7.2). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await currentSession();
  if (!s) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse("Not found", { status: 404 });
  if (parsed.data.action === "reject") {
    const r = await rejectOffer(s.userId, id);
    if (r !== true) return NextResponse.json({ error: r }, { status: r === "not_found" ? 404 : 409, headers: noStore });
    return NextResponse.json({ ok: true }, { headers: noStore });
  }
  const e2eSandbox = env().E2E === "1" && (await cookies()).get("gv-e2e-pay")?.value === "sandbox";
  const r = await acceptOffer(s.userId, id, parsed.data.method, e2eSandbox ? sandboxProvider() : paymentProvider());
  if (typeof r === "string") return NextResponse.json({ error: r }, { status: r === "not_found" ? 404 : r === "payment_unavailable" ? 503 : 409, headers: noStore });
  return NextResponse.json({ ok: true, confirmationUrl: r.confirmationUrl }, { headers: noStore });
}
