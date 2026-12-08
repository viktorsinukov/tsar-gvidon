import { NextResponse } from "next/server";
import { z } from "zod";
import { changeRecipientPhone, refundCertificate } from "@/server/certificates";
import { clientIp, hashIp } from "@/server/crypto";
import { noStore, parseJson } from "@/server/http";
import { currentSession } from "@/server/session";
import { audit } from "@/server/staff";

const Body = z.union([z.object({ action: z.literal("phone"), phone: z.string().min(5).max(32) }).strict(), z.object({ action: z.literal("refund") }).strict()]);

/** Покупатель: поменять номер получателя или вернуть деньги, пока подарок не активирован. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await currentSession();
  if (!s) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse("Not found", { status: 404 });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const r = parsed.data.action === "phone" ? await changeRecipientPhone(s.userId, id, parsed.data.phone) : await refundCertificate(s.userId, id);
  if (r === "not_found") return new NextResponse("Not found", { status: 404 });
  if (r !== true) return NextResponse.json({ error: r }, { status: r === "invalid_phone" ? 422 : 409, headers: noStore });
  await audit(s.userId, `certificate.${parsed.data.action}`, hashIp(clientIp(req.headers)), {}, { type: "certificate", id });
  return NextResponse.json({ ok: true }, { headers: noStore });
}
