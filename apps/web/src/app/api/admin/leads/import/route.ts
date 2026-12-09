import { NextResponse } from "next/server";
import { parseLeads } from "@gvidon/shared";
import { clientIp, hashIp } from "@/server/crypto";
import { noStore } from "@/server/http";
import { importLeads } from "@/server/leads";
import { audit, requirePermission } from "@/server/staff";

export const runtime = "nodejs";

/** Загрузка базы владельцев (CSV до 2 МБ, до 5 000 строк). Дубли и уже загруженные номера пропускаются. */
export async function POST(req: Request) {
  const staff = await requirePermission(req.headers, "leads.edit");
  if (!staff) return new NextResponse("Not found", { status: 404 });
  const len = Number(req.headers.get("content-length") ?? "0");
  if (!len || len > 2_100_000) return NextResponse.json({ error: "too_large" }, { status: 413, headers: noStore });
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || file.size > 2_000_000) return NextResponse.json({ error: "invalid_form" }, { status: 400, headers: noStore });
  const parsed = parseLeads(await file.text());
  const r = await importLeads(parsed.rows);
  await audit(staff.session.userId, "admin.leads.import", hashIp(clientIp(req.headers)), { created: r.created, skipped: r.skipped, invalid: parsed.invalid }, { type: "leads" });
  return NextResponse.json({ ok: true, ...r, invalid: parsed.invalid, truncated: parsed.truncated }, { headers: noStore });
}
