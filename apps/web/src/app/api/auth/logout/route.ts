import { NextResponse } from "next/server";
import { noStore } from "@/server/http";
import { revokeCurrentSession } from "@/server/session";

/** Выход: сессия отзывается, cookie удаляется. */
export async function POST() {
  await revokeCurrentSession();
  return NextResponse.json({ ok: true }, { headers: noStore });
}
