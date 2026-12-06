import { NextResponse } from "next/server";
import { z } from "zod";
import { bookReplacement } from "@/server/breach";
import { noStore, parseJson } from "@/server/http";
import { currentSession } from "@/server/session";

const Body = z.object({ bathId: z.string().uuid() }).strict();

/** Забронировать замену сорванного заказа одним нажатием. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await currentSession();
  if (!s) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const r = await bookReplacement((await params).id, s.userId, parsed.data.bathId);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.error === "not_found" ? 404 : 409, headers: noStore });
  return NextResponse.json({ ok: true, id: r.id }, { status: 201, headers: noStore });
}
