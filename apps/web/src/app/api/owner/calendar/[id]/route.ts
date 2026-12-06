import { NextResponse } from "next/server";
import { prisma } from "@gvidon/db";
import { noStore } from "@/server/http";
import { requireOwner } from "@/server/owner";

/** Снять свою отметку. Заказы сервиса так удалить нельзя. */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const owner = await requireOwner();
  if (!owner) return NextResponse.json({ error: "forbidden" }, { status: 403, headers: noStore });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "not_found" }, { status: 404, headers: noStore });
  const removed = await prisma.calendarBlock.deleteMany({
    where: { id, kind: { in: ["closed", "own_order"] }, bath: { ownerId: owner.session.userId } },
  });
  if (removed.count === 0) return NextResponse.json({ error: "not_found" }, { status: 404, headers: noStore });
  return NextResponse.json({ ok: true }, { headers: noStore });
}
