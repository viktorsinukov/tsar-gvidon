import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@gvidon/db";
import { sanitizeNotifyOff } from "@gvidon/shared";
import { noStore, parseJson } from "@/server/http";
import { currentSession } from "@/server/session";

const Body = z.object({ off: z.array(z.string().max(40)).max(20) }).strict();

/** Сохранить настройки уведомлений: список отключённых сочетаний «событие:канал». */
export async function PUT(req: Request) {
  const s = await currentSession();
  if (!s) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const off = sanitizeNotifyOff(parsed.data.off);
  await prisma.user.update({ where: { id: s.userId }, data: { notifyOff: off } });
  return NextResponse.json({ ok: true, off }, { headers: noStore });
}
