import { NextResponse } from "next/server";
import { z } from "zod";
import { acceptOffer, rejectOffer } from "@/server/bathers";
import { noStore, parseJson } from "@/server/http";
import { currentSession } from "@/server/session";

const Body = z.discriminatedUnion("action", [z.object({ action: z.literal("accept"), method: z.enum(["card", "sbp"]).default("card"), consent: z.literal(true) }).strict(), z.object({ action: z.literal("reject") }).strict()]);

/** Клиент выбирает мастера (оплата в тестовом режиме) или отклоняет предложение (прототип 7.2). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await currentSession();
  if (!s) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse("Not found", { status: 404 });
  const r = parsed.data.action === "accept" ? await acceptOffer(s.userId, id, parsed.data.method) : await rejectOffer(s.userId, id);
  if (r !== true) return NextResponse.json({ error: r }, { status: r === "not_found" ? 404 : 409, headers: noStore });
  return NextResponse.json({ ok: true }, { headers: noStore });
}
