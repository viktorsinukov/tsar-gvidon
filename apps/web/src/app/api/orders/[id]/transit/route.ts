import { actResponse, unauthorized } from "@/server/actRoute";
import { startTransit } from "@/server/acts";
import { currentSession } from "@/server/session";

/** «Выехал к клиенту» — тот, кто везёт доставку: владелец или назначенный водитель (проверка в startTransit). */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await currentSession();
  if (!s) return unauthorized();
  return actResponse(await startTransit((await params).id, s.userId));
}
