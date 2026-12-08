import { NextResponse } from "next/server";
import { z } from "zod";
import { noStore, parseJson } from "@/server/http";
import { currentSession } from "@/server/session";
import { setPayoutDetails } from "@/server/payoutDetails";
import { audit } from "@/server/staff";
import { clientIp, hashIp } from "@/server/crypto";

const Body = z
  .object({
    role: z.enum(["owner", "driver", "bather"]),
    holder: z.string().trim().min(3).max(120),
    account: z.string().regex(/^\d{20}$/),
    bik: z.string().regex(/^\d{9}$/),
    bank: z.string().trim().min(2).max(80),
  })
  .strict();

/** «Изменить реквизиты» в выплатах владельца и водителя. Данные шифруются, в ответ ничего не возвращаем. */
export async function PUT(req: Request) {
  const session = await currentSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const { role, ...d } = parsed.data;
  if (!(await setPayoutDetails(session.userId, role, d))) return NextResponse.json({ error: "forbidden" }, { status: 403, headers: noStore });
  await audit(session.userId, "payout_details.update", hashIp(clientIp(req.headers)), { role });
  return NextResponse.json({ ok: true }, { headers: noStore });
}
