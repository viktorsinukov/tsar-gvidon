import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma, type Prisma } from "@gvidon/db";
import { isValidPoint } from "@gvidon/shared";
import { noStore, parseJson } from "@/server/http";
import { basePoint, requireOwner, setDeliveryGeo } from "@/server/owner";

const Body = z
  .object({
    pricePerKm: z.number().int().min(0).max(1000),
    freeKm: z.number().int().min(0).max(200),
    tubDiscount: z.union([z.literal(0), z.literal(25), z.literal(50), z.literal(100)]),
    radiusKm: z.number().int().min(5).max(300),
    returnTo: z.enum(["base", "home"]),
    returnAddress: z.string().trim().max(300).default(""),
    base: z.object({ address: z.string().trim().min(2).max(300), lat: z.number(), lng: z.number() }).strict().refine((p) => isValidPoint(p.lat, p.lng)).nullable().default(null),
  })
  .strict();

/**
 * «Тариф и зона доставки» (прототип 5.4): цена км, бесплатные км, скидка на чан тем же рейсом, радиус зоны, стоянка.
 * Применяется ко всем баням владельца — изменения сразу видны в карточках.
 */
export async function PATCH(req: Request) {
  const owner = await requireOwner();
  if (!owner) return NextResponse.json({ error: "forbidden" }, { status: 403, headers: noStore });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const d = parsed.data;
  const uid = owner.session.userId;
  await prisma.partnerProfile.update({ where: { userId: uid }, data: { tubDiscountPct: d.tubDiscount, returnTo: d.returnTo, returnAddress: d.returnTo === "home" ? d.returnAddress || null : null } });
  const baths = await prisma.bath.findMany({ where: { ownerId: uid }, select: { id: true, deliveryTariff: true, baseAddress: true } });
  for (const b of baths) {
    const t = (b.deliveryTariff ?? {}) as Record<string, unknown>;
    const point = d.base ? { lat: d.base.lat, lng: d.base.lng } : await basePoint(b.id);
    await setDeliveryGeo(b.id, point, d.radiusKm);
    await prisma.bath.update({
      where: { id: b.id },
      data: {
        zoneRadiusKm: point ? d.radiusKm : null,
        baseAddress: d.base ? d.base.address : b.baseAddress,
        deliveryTariff: { ...t, baseFee: typeof t.baseFee === "number" ? t.baseFee : 0, nightSurcharge: typeof t.nightSurcharge === "number" ? t.nightSurcharge : 0, freeKm: d.freeKm, pricePerKm: d.pricePerKm * 100 } as Prisma.InputJsonValue,
      },
    });
  }
  return NextResponse.json({ ok: true, baths: baths.length }, { headers: noStore });
}
