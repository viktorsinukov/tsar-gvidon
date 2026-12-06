import { NextResponse } from "next/server";
import { z } from "zod";
import { deleteAccount, deletionBlockers } from "@/server/account";
import { confirmOwnCode } from "@/server/auth";
import { clientIp, hashIp } from "@/server/crypto";
import { noStore, parseJson } from "@/server/http";
import { currentSession, revokeCurrentSession } from "@/server/session";
import { audit } from "@/server/staff";

export const runtime = "nodejs";

const Body = z.object({ code: z.string().regex(/^\d{6}$/) }).strict();

/** Удалить аккаунт: нет активных заказов и рейсов, выплаты получены, код из SMS верный. */
export async function POST(req: Request) {
  const s = await currentSession();
  if (!s) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const blockers = await deletionBlockers(s.userId);
  if (blockers.length) return NextResponse.json({ error: "blocked", blockers }, { status: 409, headers: noStore });
  const ok = await confirmOwnCode(s.phone, parsed.data.code);
  if (ok !== true) return NextResponse.json({ error: ok }, { status: 422, headers: noStore });
  await revokeCurrentSession();
  await deleteAccount(s.userId);
  await audit(s.userId, "account.delete", hashIp(clientIp(req.headers)));
  return NextResponse.json({ ok: true }, { headers: noStore });
}
