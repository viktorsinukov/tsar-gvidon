import { NextResponse } from "next/server";
import { maskPhone } from "@gvidon/shared";
import { noStore } from "@/server/http";
import { currentSession } from "@/server/session";

/** Текущий пользователь: маскированный телефон, имя, роли. */
export async function GET() {
  const s = await currentSession();
  if (!s) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  return NextResponse.json(
    { phone: maskPhone(s.phone), name: s.name, roles: s.roles, activeRole: s.activeRole },
    { headers: noStore },
  );
}
