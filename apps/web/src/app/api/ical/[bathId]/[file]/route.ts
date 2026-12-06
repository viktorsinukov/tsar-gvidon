import { NextResponse } from "next/server";
import { exportIcs, icalTokenValid } from "@/server/ical";

export const runtime = "nodejs";

/** Лента занятости бани для Google, Яндекс, Авито: /api/ical/<баня>/<секрет>.ics. Без верного секрета — 404. */
export async function GET(_req: Request, { params }: { params: Promise<{ bathId: string; file: string }> }) {
  const { bathId, file } = await params;
  const m = /^([0-9a-f]{32})\.ics$/.exec(file);
  if (!/^[0-9a-f-]{36}$/i.test(bathId) || !m || !icalTokenValid(bathId, m[1]!)) return new NextResponse("Not found", { status: 404 });
  const ics = await exportIcs(bathId);
  if (!ics) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(ics, { headers: { "Content-Type": "text/calendar; charset=utf-8", "Cache-Control": "private, max-age=300", "X-Content-Type-Options": "nosniff", "Content-Disposition": 'inline; filename="calendar.ics"' } });
}
