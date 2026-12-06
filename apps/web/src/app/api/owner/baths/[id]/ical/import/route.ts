import { NextResponse } from "next/server";
import { noStore } from "@/server/http";
import { importFile } from "@/server/ical";
import { ownedBath, requireOwner } from "@/server/owner";

export const runtime = "nodejs";

/** Загрузить файл .ics (выгрузка из Авито или другого календаря) — до 1 МБ. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const o = await requireOwner();
  if (!o) return NextResponse.json({ error: "forbidden" }, { status: 403, headers: noStore });
  const { id } = await params;
  if (!(await ownedBath(o.session.userId, id))) return NextResponse.json({ error: "not_found" }, { status: 404, headers: noStore });
  const len = Number(req.headers.get("content-length") ?? "0");
  if (!len || len > 1_100_000) return NextResponse.json({ error: "too_large" }, { status: 413, headers: noStore });
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || file.size > 1_000_000) return NextResponse.json({ error: "invalid_form" }, { status: 400, headers: noStore });
  const text = await file.text();
  if (!text.includes("BEGIN:VCALENDAR")) return NextResponse.json({ error: "not_ical" }, { status: 422, headers: noStore });
  return NextResponse.json({ ok: true, ...(await importFile(id, text)) }, { headers: noStore });
}
