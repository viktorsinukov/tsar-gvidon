import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@gvidon/db";
import { noStore, parseJson } from "@/server/http";
import { currentSession } from "@/server/session";
import { threadMessages, threadPost } from "@/server/chats";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await currentSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  const items = await threadMessages((await params).id, session.userId);
  if (!items) return new NextResponse("Not found", { status: 404 });
  return NextResponse.json({ items }, { headers: noStore });
}

const Body = z.object({ text: z.string().trim().min(1).max(2000) }).strict();

/** Сообщение в чат из раздела «Чаты» кабинета. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await currentSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const recent = await prisma.chatMessage.count({ where: { authorId: session.userId, createdAt: { gt: new Date(Date.now() - 60_000) } } });
  if (recent >= 20) return NextResponse.json({ error: "rate_limited" }, { status: 429, headers: noStore });
  const r = await threadPost((await params).id, session.userId, parsed.data.text);
  if (!r) return new NextResponse("Not found", { status: 404 });
  return NextResponse.json(r, { status: 201, headers: noStore });
}
