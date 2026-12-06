import { NextResponse } from "next/server";
import { deletionBlockers } from "@/server/account";
import { requestCode } from "@/server/auth";
import { clientIp, hashIp } from "@/server/crypto";
import { noStore } from "@/server/http";
import { currentSession } from "@/server/session";

/** Код подтверждения удаления — на номер аккаунта (не на произвольный). */
export async function POST(req: Request) {
  const s = await currentSession();
  if (!s) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  // Удалить нельзя — код не отправляем, сразу объясняем почему.
  const blockers = await deletionBlockers(s.userId);
  if (blockers.length) return NextResponse.json({ error: "blocked", blockers }, { status: 409, headers: noStore });
  const r = await requestCode(s.phone, hashIp(clientIp(req.headers)), "delete");
  if (!r.ok) return NextResponse.json(r, { status: r.error === "rate_limited" ? 429 : 422, headers: noStore });
  return NextResponse.json(r, { headers: noStore });
}
