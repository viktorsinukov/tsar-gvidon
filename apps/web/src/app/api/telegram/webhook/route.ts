import { NextResponse } from "next/server";
import { securityEvent } from "@/lib/securityLog";
import { clientIp } from "@/server/crypto";
import { handleUpdate, webhookAuthorized } from "@/server/telegram";

export const runtime = "nodejs";

/** Вебхук Telegram: принимает только запросы с секретом X-Telegram-Bot-Api-Secret-Token. Чужим — 404. */
export async function POST(req: Request) {
  if (!webhookAuthorized(req.headers.get("x-telegram-bot-api-secret-token"))) {
    securityEvent("access_denied", { ip: clientIp(req.headers), path: "/api/telegram/webhook", reason: "bad_secret" });
    return new NextResponse("Not found", { status: 404 });
  }
  const len = Number(req.headers.get("content-length") ?? "0");
  if (len > 100_000) return new NextResponse("Too large", { status: 413 });
  const update = (await req.json().catch(() => null)) as Parameters<typeof handleUpdate>[0] | null;
  if (update && typeof update === "object") {
    try {
      await handleUpdate(update);
    } catch (e) {
      console.error(JSON.stringify({ level: "error", kind: "telegram", error: e instanceof Error ? e.message : "unknown" }));
    }
  }
  // Telegram повторяет запрос при не-200 — отвечаем 200 всегда, ошибки уходят в журнал.
  return NextResponse.json({ ok: true });
}
