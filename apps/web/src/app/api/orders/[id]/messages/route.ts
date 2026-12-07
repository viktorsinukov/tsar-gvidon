import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@gvidon/db";
import { noStore, parseJson } from "@/server/http";
import { listMessages, postMessage } from "@/server/orders";
import { currentSession } from "@/server/session";

type Ctx = { params: Promise<{ id: string }> };
const Body = z.object({ text: z.string().trim().min(1).max(2000) }).strict();
const MAX_PER_MINUTE = 20;

/** Сообщения чата заказа. */
export async function GET(_req: Request, { params }: Ctx) {
  const session = await currentSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  const items = await listMessages((await params).id, session.userId);
  if (items === null) return NextResponse.json({ error: "not_found" }, { status: 404, headers: noStore });
  return NextResponse.json({ items }, { headers: noStore });
}

/** Написать в чат заказа. До 3 часов до доставки телефоны и ссылки скрываются; лимит частоты. */
export async function POST(req: Request, { params }: Ctx) {
  const session = await currentSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const recent = await prisma.chatMessage.count({ where: { authorId: session.userId, createdAt: { gt: new Date(Date.now() - 60_000) } } });
  if (recent >= MAX_PER_MINUTE) return NextResponse.json({ error: "rate_limited" }, { status: 429, headers: noStore });
  const r = await postMessage((await params).id, session.userId, parsed.data.text);
  if (!r) return NextResponse.json({ error: "not_found" }, { status: 404, headers: noStore });
  return NextResponse.json({ ok: true, ...r }, { status: 201, headers: noStore });
}
