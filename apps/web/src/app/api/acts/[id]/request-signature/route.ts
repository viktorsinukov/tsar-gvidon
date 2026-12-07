import { actResponse, unauthorized } from "@/server/actRoute";
import { requestSignature } from "@/server/acts";
import { currentSession } from "@/server/session";

/** Отправить клиенту код для подписи акта выдачи или забора (нужно минимум 2 фото; повтор — не чаще раза в минуту). */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await currentSession();
  if (!s) return unauthorized();
  return actResponse(await requestSignature((await params).id, s.userId));
}
