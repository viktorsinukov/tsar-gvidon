import { NextResponse } from "next/server";
import { noStore } from "@/server/http";
import { requireOwner } from "@/server/owner";
import { createLinkUrl, telegramEnabled, unlink } from "@/server/telegram";

/** Ссылка для привязки Telegram (одноразовая, 15 минут). */
export async function POST() {
  const o = await requireOwner();
  if (!o) return NextResponse.json({ error: "forbidden" }, { status: 403, headers: noStore });
  if (!telegramEnabled()) return NextResponse.json({ error: "disabled" }, { status: 409, headers: noStore });
  return NextResponse.json({ ok: true, url: await createLinkUrl(o.session.userId) }, { headers: noStore });
}

/** Отключить уведомления в Telegram. */
export async function DELETE() {
  const o = await requireOwner();
  if (!o) return NextResponse.json({ error: "forbidden" }, { status: 403, headers: noStore });
  await unlink(o.session.userId);
  return NextResponse.json({ ok: true }, { headers: noStore });
}
