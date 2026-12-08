import { NextResponse } from "next/server";
import { z } from "zod";
import { noStore, parseJson } from "@/server/http";
import { requireOwner } from "@/server/owner";
import { updatePacking } from "@/server/logistics";

const Who = z.string().regex(/^(self|portal|[0-9a-f-]{36})$/i);
const Body = z
  .object({
    toggle: z.string().max(8).optional(),
    all: z.literal(true).optional(),
    ready: z.boolean().optional(),
    deliveryBy: Who.optional(),
    pickupBy: Who.optional(),
  })
  .strict();

/** Лист сборки и «кто везёт» по заказу (прототип 5.3). */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const owner = await requireOwner();
  if (!owner) return NextResponse.json({ error: "forbidden" }, { status: 403, headers: noStore });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse("Not found", { status: 404 });
  const r = await updatePacking(id, owner.session.userId, parsed.data);
  if (r === "not_found") return new NextResponse("Not found", { status: 404 });
  if (r !== true) return NextResponse.json({ error: r }, { status: 409, headers: noStore });
  return NextResponse.json({ ok: true }, { headers: noStore });
}
