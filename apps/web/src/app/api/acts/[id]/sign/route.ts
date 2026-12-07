import { z } from "zod";
import { actResponse, unauthorized } from "@/server/actRoute";
import { signAct } from "@/server/acts";
import { clientIp, hashIp } from "@/server/crypto";
import { parseJson } from "@/server/http";
import { currentSession } from "@/server/session";
import { audit } from "@/server/staff";

const Body = z.object({ code: z.string().regex(/^\d{6}$/) }).strict();

/** Клиент подписывает акт кодом из SMS (5 попыток, код живёт 30 минут). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await currentSession();
  if (!s) return unauthorized();
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const { id } = await params;
  const r = await signAct(id, s.userId, parsed.data.code);
  if (r === true) await audit(s.userId, "act.sign", hashIp(clientIp(req.headers)), {}, { type: "act", id });
  return actResponse(r);
}
