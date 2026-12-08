import { NextResponse } from "next/server";
import { requireBather, withdrawOffer } from "@/server/bathers";
import { noStore } from "@/server/http";

/** Отозвать своё предложение, пока клиент не выбрал. */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const b = await requireBather();
  if (!b) return NextResponse.json({ error: "forbidden" }, { status: 403, headers: noStore });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse("Not found", { status: 404 });
  const r = await withdrawOffer(b.session.userId, id);
  if (r !== true) return NextResponse.json({ error: r }, { status: 409, headers: noStore });
  return NextResponse.json({ ok: true }, { headers: noStore });
}
