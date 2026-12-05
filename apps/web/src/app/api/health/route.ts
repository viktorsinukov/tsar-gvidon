import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Проверка живости для балансировщика и мониторинга. Ничего не раскрывает. */
export function GET() {
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
