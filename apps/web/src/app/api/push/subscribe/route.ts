import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@gvidon/db";
import { noStore, parseJson } from "@/server/http";
import { pushEnabled, saveSubscription } from "@/server/push";
import { currentSession } from "@/server/session";

const Body = z
  .object({
    endpoint: z.string().url().max(1000),
    keys: z.object({ p256dh: z.string().regex(/^[A-Za-z0-9_-]{80,100}$/), auth: z.string().regex(/^[A-Za-z0-9_-]{20,30}$/) }).strict(),
    expirationTime: z.number().nullable().optional(),
  })
  .strict();

/** Подписаться на пуш-уведомления в этом браузере. */
export async function POST(req: Request) {
  const s = await currentSession();
  if (!s) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  if (!pushEnabled()) return NextResponse.json({ error: "disabled" }, { status: 409, headers: noStore });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const ok = await saveSubscription(s.userId, { endpoint: parsed.data.endpoint, p256dh: parsed.data.keys.p256dh, auth: parsed.data.keys.auth });
  if (!ok) return NextResponse.json({ error: "bad_subscription" }, { status: 422, headers: noStore });
  return NextResponse.json({ ok: true }, { status: 201, headers: noStore });
}

const Del = z.object({ endpoint: z.string().url().max(1000) }).strict();

/** Отписать этот браузер. */
export async function DELETE(req: Request) {
  const s = await currentSession();
  if (!s) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  const parsed = await parseJson(req, Del);
  if ("response" in parsed) return parsed.response;
  await prisma.pushSubscription.deleteMany({ where: { userId: s.userId, endpoint: parsed.data.endpoint } });
  return NextResponse.json({ ok: true }, { headers: noStore });
}
