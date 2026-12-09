import { NextResponse } from "next/server";
import { env } from "@/server/env";
import { applyEvent, parseEvents, webhookAuthorized } from "@/server/telephony";

/** События звонков от оператора. Доступ — по секрету в заголовке X-Telephony-Secret; без него — 404. */
export async function POST(req: Request, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  if (provider !== env().TELEPHONY_PROVIDER || !webhookAuthorized(req.headers.get("x-telephony-secret"))) return new NextResponse("Not found", { status: 404 });
  const body = await req.json().catch(() => null);
  const events = parseEvents(body);
  if (!events) return NextResponse.json({ error: "bad_event" }, { status: 400 });
  for (const e of events) await applyEvent(provider, e);
  return NextResponse.json({ ok: true, applied: events.length });
}
