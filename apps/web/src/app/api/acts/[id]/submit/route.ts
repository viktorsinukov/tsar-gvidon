import { actResponse, unauthorized } from "@/server/actRoute";
import { submitReturn } from "@/server/acts";
import { currentSession } from "@/server/session";

/** Клиент сдаёт баню: акт сдачи с фото и отметкой состояния. */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await currentSession();
  if (!s) return unauthorized();
  return actResponse(await submitReturn((await params).id, s.userId));
}
