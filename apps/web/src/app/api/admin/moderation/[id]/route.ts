import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@gvidon/db";
import { clientIp, hashIp } from "@/server/crypto";
import { noStore, parseJson } from "@/server/http";
import { bathView } from "@/server/owner";
import { audit, requirePermission } from "@/server/staff";

const Body = z.discriminatedUnion("decision", [
  z.object({ decision: z.literal("approve") }).strict(),
  z.object({ decision: z.literal("reject"), note: z.string().trim().min(5).max(1000) }).strict(),
]);

/** Решение модератора по бане: опубликовать или вернуть владельцу с причиной (ТЗ 11). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const staff = await requirePermission(req.headers, "moderation.edit");
  if (!staff) return new NextResponse("Not found", { status: 404 });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse("Not found", { status: 404 });
  const bath = await prisma.bath.findUnique({ where: { id } });
  if (!bath) return new NextResponse("Not found", { status: 404 });
  if (bath.status !== "moderation") return NextResponse.json({ error: "wrong_status", status: bath.status }, { status: 409, headers: noStore });
  const ipHash = hashIp(clientIp(req.headers));
  const actor = staff.session.userId;

  if (parsed.data.decision === "reject") {
    await prisma.bath.update({ where: { id }, data: { status: "rejected", moderationNote: parsed.data.note } });
    await audit(actor, "moderation.bath.reject", ipHash, { note: parsed.data.note }, { type: "bath", id });
    return NextResponse.json({ ok: true, status: "rejected" }, { headers: noStore });
  }

  // Повторная проверка полноты на сервере: модератор не может опубликовать недозаполненную баню.
  const view = await bathView(bath);
  if (view.missing.length) return NextResponse.json({ error: "incomplete", missing: view.missing }, { status: 422, headers: noStore });

  await prisma.$transaction([
    prisma.bath.update({ where: { id }, data: { status: "published", publishedAt: new Date(), moderationNote: null } }),
    prisma.partnerProfile.updateMany({ where: { userId: bath.ownerId, status: "pending" }, data: { status: "verified" } }),
  ]);
  await audit(actor, "moderation.bath.approve", ipHash, {}, { type: "bath", id });
  return NextResponse.json({ ok: true, status: "published" }, { headers: noStore });
}
