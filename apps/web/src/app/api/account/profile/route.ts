import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@gvidon/db";
import { sanitizeNotifyOff } from "@gvidon/shared";
import { clientIp, hashIp } from "@/server/crypto";
import { noStore, parseJson } from "@/server/http";
import { currentSession } from "@/server/session";

const Body = z
  .object({
    name: z.string().trim().min(1).max(80),
    email: z.union([z.literal(""), z.string().trim().email().max(120)]),
    defaultAddress: z.string().trim().max(300),
    statusNotify: z.boolean(),
    marketing: z.boolean(),
  })
  .strict();

/** «Профиль» клиента (прототип 7.4): имя, почта для чеков, адрес по умолчанию, уведомления о статусе, предложения и скидки. */
export async function PATCH(req: Request) {
  const s = await currentSession();
  if (!s) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const d = parsed.data;
  const user = await prisma.user.findUniqueOrThrow({ where: { id: s.userId }, select: { notifyOff: true } });
  const keep = user.notifyOff.filter((k) => !k.startsWith("order_status:"));
  const off = sanitizeNotifyOff(d.statusNotify ? keep : [...keep, "order_status:sms", "order_status:push"]);
  await prisma.user.update({ where: { id: s.userId }, data: { name: d.name, email: d.email || null, defaultAddress: d.defaultAddress || null, notifyOff: off } });
  const active = await prisma.consent.findFirst({ where: { userId: s.userId, kind: "marketing", revokedAt: null } });
  if (d.marketing && !active) await prisma.consent.create({ data: { userId: s.userId, kind: "marketing", version: "marketing-2026-12", ipHash: hashIp(clientIp(req.headers)) } });
  if (!d.marketing && active) await prisma.consent.updateMany({ where: { userId: s.userId, kind: "marketing", revokedAt: null }, data: { revokedAt: new Date() } });
  return NextResponse.json({ ok: true }, { headers: noStore });
}
