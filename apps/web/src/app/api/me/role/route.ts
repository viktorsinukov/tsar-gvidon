import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@gvidon/db";
import { noStore, parseJson } from "@/server/http";
import { currentSession } from "@/server/session";

const Body = z.object({ role: z.enum(["client", "owner", "driver", "bather"]) }).strict();

/** Переключение активной роли — только среди ролей, которые у пользователя есть. */
export async function POST(req: Request) {
  const s = await currentSession();
  if (!s) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  if (!s.roles.includes(parsed.data.role)) {
    return NextResponse.json({ error: "role_not_granted" }, { status: 403, headers: noStore });
  }
  await prisma.session.update({ where: { id: s.id }, data: { activeRole: parsed.data.role } });
  return NextResponse.json({ ok: true, activeRole: parsed.data.role }, { headers: noStore });
}
