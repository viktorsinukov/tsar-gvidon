import { NextResponse } from "next/server";
import { requestCode } from "@/server/auth";
import { clientIp, hashIp } from "@/server/crypto";
import { noStore } from "@/server/http";
import { currentSession } from "@/server/session";

/** Код подтверждения удаления — на номер аккаунта (не на произвольный). */
export async function POST(req: Request) {
  const s = await currentSession();
  if (!s) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  const r = await requestCode(s.phone, hashIp(clientIp(req.headers)), "delete");
  if (!r.ok) return NextResponse.json(r, { status: r.error === "rate_limited" ? 429 : 422, headers: noStore });
  return NextResponse.json(r, { headers: noStore });
}
