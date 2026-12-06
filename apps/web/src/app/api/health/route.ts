import { NextResponse } from "next/server";
import { prisma } from "@gvidon/db";

export const dynamic = "force-dynamic";

/**
 * Проверка живости для балансировщика и мониторинга. Ничего не раскрывает.
 * ?db=1 — дополнительно проверяет связь с базой (для проверки готовности после выкладки).
 */
export async function GET(req: Request) {
  const headers = { "Cache-Control": "no-store" };
  if (new URL(req.url).searchParams.get("db") === "1") {
    try {
      await prisma.$queryRaw`SELECT 1`;
    } catch {
      return NextResponse.json({ ok: false }, { status: 503, headers });
    }
  }
  return NextResponse.json({ ok: true }, { headers });
}
