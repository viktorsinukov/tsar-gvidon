import { NextResponse } from "next/server";
import { z } from "zod";
import { actResponse, unauthorized } from "@/server/actRoute";
import { actsFor, saveDraft } from "@/server/acts";
import { noStore, parseJson } from "@/server/http";
import { orderFor } from "@/server/orders";
import { currentSession } from "@/server/session";

type Ctx = { params: Promise<{ id: string }> };

/** Акты заказа с фото — сторонам заказа и назначенному водителю. */
export async function GET(_req: Request, { params }: Ctx) {
  const s = await currentSession();
  if (!s) return unauthorized();
  const { id } = await params;
  if (!(await orderFor(id, s.userId))) return NextResponse.json({ error: "not_found" }, { status: 404, headers: noStore });
  return NextResponse.json({ acts: await actsFor(id, s.userId) }, { headers: noStore });
}

const Body = z
  .object({
    stage: z.enum(["handover", "return", "pickup"]),
    checks: z.object({ kit: z.record(z.string().max(30), z.boolean()).optional(), condition: z.enum(["clean", "dirty", "damaged"]).optional() }).strict(),
    notes: z.string().trim().max(2000).default(""),
    decision: z.enum(["agree", "cleaning", "damage"]).nullable().default(null),
  })
  .strict();

/** Сохранить черновик акта своей стадии (фото загружаются отдельно в /api/media с actId). */
export async function POST(req: Request, { params }: Ctx) {
  const s = await currentSession();
  if (!s) return unauthorized();
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  return actResponse(await saveDraft((await params).id, s.userId, parsed.data));
}
