import { NextResponse } from "next/server";
import { consumeSso } from "@/server/auth";

/** Обмен одноразового пропуска из админки на сессию CRM. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const r = await consumeSso(url.searchParams.get("t") ?? "", req.headers);
  const base = process.env.CRM_ORIGIN ?? url.origin;
  return NextResponse.redirect(r.ok ? `${base}/` : `${base}/login?e=${r.reason}`, { status: 303, headers: { "Referrer-Policy": "no-referrer", "Cache-Control": "no-store" } });
}
