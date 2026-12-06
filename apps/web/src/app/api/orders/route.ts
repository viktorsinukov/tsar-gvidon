import { NextResponse } from "next/server";
import { z } from "zod";
import { isValidPoint } from "@gvidon/shared";
import { clientIp, hashIp } from "@/server/crypto";
import { noStore, parseJson } from "@/server/http";
import { createOrder, type CreateError } from "@/server/orders";
import { currentSession } from "@/server/session";
import { audit } from "@/server/staff";

const Body = z
  .object({
    bathId: z.string().uuid(),
    deliveryAt: z.string().datetime({ offset: true }),
    pickupAt: z.string().datetime({ offset: true }),
    selfPickup: z.boolean(),
    address: z
      .object({ text: z.string().trim().min(2).max(300), lat: z.number(), lng: z.number() })
      .strict()
      .refine((a) => isValidPoint(a.lat, a.lng))
      .nullable(),
    extras: z.array(z.object({ id: z.string().uuid(), qty: z.number().int().min(1).max(20) }).strict()).max(30),
    comment: z.string().trim().max(1000).default(""),
  })
  .strict();

const STATUS: Partial<Record<CreateError, number>> = { bath_not_found: 404, dates_taken: 409, too_many_pending: 429, own_bath: 403 };

/** Заявка на баню. Сумму считает только сервер; даты бронируются атомарно. */
export async function POST(req: Request) {
  const session = await currentSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const d = parsed.data;
  const result = await createOrder(session.userId, {
    bathId: d.bathId,
    deliveryAt: new Date(d.deliveryAt),
    pickupAt: new Date(d.pickupAt),
    selfPickup: d.selfPickup,
    address: d.address,
    extras: d.extras,
    comment: d.comment,
  });
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: STATUS[result.error] ?? 422, headers: noStore });
  await audit(session.userId, "order.create", hashIp(clientIp(req.headers)), {}, { type: "order", id: result.id });
  return NextResponse.json({ ok: true, id: result.id }, { status: 201, headers: noStore });
}
