import { z } from "zod";
import { actResponse, unauthorized } from "@/server/actRoute";
import { disputeAct } from "@/server/acts";
import { clientIp, hashIp } from "@/server/crypto";
import { parseJson } from "@/server/http";
import { currentSession } from "@/server/session";
import { audit } from "@/server/staff";

const Body = z.object({ reason: z.string().trim().min(5).max(1000) }).strict();

/** Клиент не согласен с актом забора — спор рассматривает поддержка по фото. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await currentSession();
  if (!s) return unauthorized();
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const { id } = await params;
  const r = await disputeAct(id, s.userId, parsed.data.reason);
  if (r === true) await audit(s.userId, "act.dispute", hashIp(clientIp(req.headers)), {}, { type: "act", id });
  return actResponse(r);
}
