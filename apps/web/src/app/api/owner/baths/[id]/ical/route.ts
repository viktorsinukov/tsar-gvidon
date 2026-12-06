import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@gvidon/db";
import { allowedCalendarUrl } from "@gvidon/shared";
import { noStore, parseJson } from "@/server/http";
import { syncBath } from "@/server/ical";
import { ownedBath, requireOwner } from "@/server/owner";

const Body = z.object({ url: z.string().trim().max(2000).nullable() }).strict();

/** Адрес внешнего календаря (iCal) для бани: сохранить и сразу синхронизировать, или отключить (null). */
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const o = await requireOwner();
  if (!o) return NextResponse.json({ error: "forbidden" }, { status: 403, headers: noStore });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const { id } = await params;
  if (!(await ownedBath(o.session.userId, id))) return NextResponse.json({ error: "not_found" }, { status: 404, headers: noStore });
  const url = parsed.data.url || null;
  if (url && !allowedCalendarUrl(url)) return NextResponse.json({ error: "bad_url", fields: ["url"] }, { status: 422, headers: noStore });
  await prisma.bath.update({ where: { id }, data: { icalImportUrl: url, icalSyncedAt: null, icalSyncNote: null } });
  if (!url) {
    await prisma.calendarBlock.deleteMany({ where: { bathId: id, kind: "external", endsAt: { gt: new Date() } } });
    return NextResponse.json({ ok: true }, { headers: noStore });
  }
  const r = await syncBath(id);
  return NextResponse.json({ ok: !("error" in r), ...r }, { headers: noStore });
}

/** Синхронизировать сейчас. */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const o = await requireOwner();
  if (!o) return NextResponse.json({ error: "forbidden" }, { status: 403, headers: noStore });
  const { id } = await params;
  if (!(await ownedBath(o.session.userId, id))) return NextResponse.json({ error: "not_found" }, { status: 404, headers: noStore });
  const r = await syncBath(id);
  return NextResponse.json({ ok: !("error" in r), ...r }, { status: "error" in r && r.error === "no_url" ? 409 : 200, headers: noStore });
}
