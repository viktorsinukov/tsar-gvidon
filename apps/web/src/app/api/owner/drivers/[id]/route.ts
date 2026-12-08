import { NextResponse } from "next/server";
import { z } from "zod";
import { noStore, parseJson } from "@/server/http";
import { requireOwner } from "@/server/owner";
import { setOwnDriver } from "@/server/logistics";

const Body = z.object({ onDuty: z.boolean().optional(), remove: z.literal(true).optional() }).strict();

/** Свой водитель: «на линии» / «выходной», удалить. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const owner = await requireOwner();
  if (!owner) return NextResponse.json({ error: "forbidden" }, { status: 403, headers: noStore });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse("Not found", { status: 404 });
  if (!(await setOwnDriver(owner.session.userId, id, parsed.data))) return new NextResponse("Not found", { status: 404 });
  return NextResponse.json({ ok: true }, { headers: noStore });
}
