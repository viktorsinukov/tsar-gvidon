import { actResponse, unauthorized } from "@/server/actRoute";
import { startTransit } from "@/server/acts";
import { requireOwner } from "@/server/owner";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const owner = await requireOwner();
  if (!owner) return unauthorized();
  return actResponse(await startTransit((await params).id, owner.session.userId));
}
