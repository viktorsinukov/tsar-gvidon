import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@gvidon/db";
import { noStore, parseJson } from "@/server/http";
import { requireOwner } from "@/server/owner";

const Body = z.object({ bathId: z.string().uuid().nullable(), gift: z.enum(["discount10", "brooms"]).nullable() }).strict();

/** «Подарок за отзыв» (прототип 5.6): для одной бани или для всех сразу. Скидку даёт владелец — платформа за это не берёт. */
export async function PATCH(req: Request) {
  const owner = await requireOwner();
  if (!owner) return NextResponse.json({ error: "forbidden" }, { status: 403, headers: noStore });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const { bathId, gift } = parsed.data;
  const r = await prisma.bath.updateMany({ where: { ownerId: owner.session.userId, ...(bathId ? { id: bathId } : {}) }, data: { reviewGift: gift } });
  if (bathId && r.count === 0) return new NextResponse("Not found", { status: 404 });
  return NextResponse.json({ ok: true, baths: r.count }, { headers: noStore });
}
