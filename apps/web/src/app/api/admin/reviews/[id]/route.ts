import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@gvidon/db";
import { clientIp, hashIp } from "@/server/crypto";
import { noStore, parseJson } from "@/server/http";
import { audit, requireStaff } from "@/server/staff";

const Body = z.object({ status: z.enum(["published", "hidden"]) }).strict();

/** Модерация отзыва: скрыть или вернуть (ТЗ 11). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaff(req.headers, ["moderator", "support"]);
  if (!staff) return new NextResponse("Not found", { status: 404 });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse("Not found", { status: 404 });
  const r = await prisma.review.updateMany({ where: { id }, data: { status: parsed.data.status } });
  if (r.count === 0) return new NextResponse("Not found", { status: 404 });
  await audit(staff.session.userId, `moderation.review.${parsed.data.status === "hidden" ? "hide" : "show"}`, hashIp(clientIp(req.headers)), {}, { type: "review", id });
  return NextResponse.json({ ok: true }, { headers: noStore });
}
