import { NextResponse } from "next/server";
import { z } from "zod";
import { noStore, parseJson } from "@/server/http";
import { requireOwner } from "@/server/owner";
import { addOwnDriver } from "@/server/logistics";

const Body = z.object({ name: z.string().trim().min(2).max(60), phone: z.string().trim().min(10).max(20) }).strict();

/** «+ Добавить своего водителя» (прототип 5.4). Телефон хранится зашифрованным, в кабинете — маска. */
export async function POST(req: Request) {
  const owner = await requireOwner();
  if (!owner) return NextResponse.json({ error: "forbidden" }, { status: 403, headers: noStore });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const r = await addOwnDriver(owner.session.userId, parsed.data.name, parsed.data.phone);
  if ("error" in r) return NextResponse.json(r, { status: r.error === "too_many" ? 429 : 422, headers: noStore });
  return NextResponse.json(r, { status: 201, headers: noStore });
}
