import { NextResponse } from "next/server";
import { noStore } from "@/server/http";
import { requireStaff } from "@/server/staff";
import { createLinkUrl, telegramEnabled, unlink } from "@/server/telegram";

/** Сотрудник: ссылка для привязки Telegram — туда приходят напоминания о задачах CRM и новые обращения. */
export async function POST(req: Request) {
  const st = await requireStaff(req.headers);
  if (!st) return new NextResponse("Not found", { status: 404 });
  if (!telegramEnabled()) return NextResponse.json({ error: "disabled" }, { status: 409, headers: noStore });
  return NextResponse.json({ ok: true, url: await createLinkUrl(st.session.userId) }, { headers: noStore });
}

export async function DELETE(req: Request) {
  const st = await requireStaff(req.headers);
  if (!st) return new NextResponse("Not found", { status: 404 });
  await unlink(st.session.userId);
  return NextResponse.json({ ok: true }, { headers: noStore });
}
