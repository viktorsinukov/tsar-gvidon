import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma, Prisma } from "@gvidon/db";
import { hourlyExceedsDay, sanitizeChecklist, sanitizeKit, sanitizeWindows } from "@gvidon/shared";
import { noStore, parseJson } from "@/server/http";
import { bathView, ownedBath, requireOwner, setDeliveryGeo } from "@/server/owner";

const rub = z.number().int().min(0).max(10_000_000);
const kop = (r: number) => r * 100;

const Basics = z
  .object({
    title: z.string().trim().min(3).max(80),
    type: z.enum(["barrel", "quadro", "on_wheels", "hot_tub", "plunge_pool"]),
    description: z.string().trim().max(3000),
    prices: z.object({ day1: rub.min(1), day2: rub.min(1), day3plus: rub.min(1) }).strict(),
    hourly: z
      .object({
        minHours: z.number().int().min(1).max(6),
        packagePrice: rub.min(1),
        extraHourPrice: rub,
        reducedHourPrice: rub.nullable(),
      })
      .strict()
      .nullable(),
  })
  .strict();

const Inside = z
  .object({
    year: z.number().int().min(1990).max(new Date().getFullYear() + 1),
    capacity: z.number().int().min(1).max(100),
    sizeText: z.string().trim().max(60),
    material: z.string().trim().max(60),
    weightKg: z.number().int().min(50).max(10_000).nullable(),
    heatMinutes: z.number().int().min(5).max(600).nullable().optional(),
    manufacturer: z.string().trim().max(80).optional(),
    checklist: z.record(z.string(), z.union([z.array(z.string().max(40)).max(30), z.record(z.string().max(40), z.string().max(60))])),
  })
  .strict();

const Kit = z.object({ kit: z.array(z.object({ item: z.string().max(40), label: z.string().max(60).optional(), qty: z.union([z.number().int().min(1).max(100), z.string().max(20)]), note: z.string().max(80).optional() }).strict()).max(30) }).strict();

const Rules = z.object({ deposit: rub, cleaningFee: rub, rules: z.string().trim().max(3000), reviewGift: z.enum(["discount10", "brooms"]).nullable().optional(), videoChapters: z.array(z.enum(["stove", "water", "light", "tub", "safety", "cleanup"])).max(6).optional() }).strict();

const Delivery = z
  .object({
    selfPickup: z.boolean(),
    baseAddress: z.string().trim().max(300),
    lat: z.number().min(41).max(82).nullable(), // территория России
    lng: z.number().min(19).max(180).nullable(),
    radiusKm: z.number().int().min(1).max(500).nullable(),
    tariff: z.object({ baseFee: rub, freeKm: z.number().int().min(0).max(500), pricePerKm: rub, nightSurcharge: rub }).strict(),
    windows: z.array(z.object({ weekday: z.number().int().min(1).max(7), from: z.number().int().min(0).max(1440), to: z.number().int().min(0).max(1440), leg: z.enum(["delivery", "pickup"]).optional() }).strict()).max(50),
  })
  .strict();

const Body = z.discriminatedUnion("step", [
  z.object({ step: z.literal("basics"), data: Basics }).strict(),
  z.object({ step: z.literal("inside"), data: Inside }).strict(),
  z.object({ step: z.literal("kit"), data: Kit }).strict(),
  z.object({ step: z.literal("rules"), data: Rules }).strict(),
  z.object({ step: z.literal("delivery"), data: Delivery }).strict(),
]);

type Ctx = { params: Promise<{ id: string }> };

/** Карточка своей бани со всеми шагами и списком незаполненного. */
export async function GET(_req: Request, { params }: Ctx) {
  const owner = await requireOwner();
  if (!owner) return NextResponse.json({ error: "forbidden" }, { status: 403, headers: noStore });
  const bath = await ownedBath(owner.session.userId, (await params).id);
  if (!bath) return NextResponse.json({ error: "not_found" }, { status: 404, headers: noStore });
  return NextResponse.json(await bathView(bath), { headers: noStore });
}

/** Сохранение шага мастера. Изменение витрины опубликованной бани отправляет её на повторную модерацию. */
export async function PATCH(req: Request, { params }: Ctx) {
  const owner = await requireOwner();
  if (!owner) return NextResponse.json({ error: "forbidden" }, { status: 403, headers: noStore });
  const bath = await ownedBath(owner.session.userId, (await params).id);
  if (!bath) return NextResponse.json({ error: "not_found" }, { status: 404, headers: noStore });
  if (bath.status === "hidden") return NextResponse.json({ error: "bath_hidden" }, { status: 409, headers: noStore });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;

  let data: Prisma.BathUpdateInput = {};
  const warnings: string[] = [];
  const body = parsed.data;

  switch (body.step) {
    case "basics": {
      const d = body.data;
      const prices = { day1: kop(d.prices.day1), day2: kop(d.prices.day2), day3plus: kop(d.prices.day3plus) };
      const hourly = d.hourly
        ? {
            minHours: d.hourly.minHours,
            packagePrice: kop(d.hourly.packagePrice),
            extraHourPrice: kop(d.hourly.extraHourPrice),
            reducedHourPrice: d.hourly.reducedHourPrice === null ? null : kop(d.hourly.reducedHourPrice),
          }
        : null;
      if (hourly) {
        const capped = hourlyExceedsDay(prices, hourly);
        if (capped.length) warnings.push(`Почасовая дороже суток с ${capped[0]} ч — клиент заплатит цену суток`);
      }
      const showcaseChanged = d.title !== bath.title || d.type !== bath.type || d.description !== (bath.description ?? "");
      data = {
        title: d.title,
        type: d.type,
        description: d.description || null,
        priceDay1: prices.day1,
        priceDay2: prices.day2,
        priceDay3plus: prices.day3plus,
        hourly: hourly ?? Prisma.DbNull,
        ...(bath.status === "published" && showcaseChanged ? { status: "moderation", submittedAt: new Date() } : {}),
      };
      break;
    }
    case "inside": {
      const d = body.data;
      data = {
        year: d.year,
        capacity: d.capacity,
        sizeText: d.sizeText || null,
        material: d.material || null,
        weightKg: d.weightKg,
        ...(d.heatMinutes !== undefined ? { heatMinutes: d.heatMinutes } : {}),
        ...(d.manufacturer !== undefined ? { manufacturer: d.manufacturer || null } : {}),
        checklist: sanitizeChecklist(d.checklist) as Prisma.InputJsonValue,
      };
      break;
    }
    case "kit":
      data = { kit: sanitizeKit(body.data.kit) as unknown as Prisma.InputJsonValue };
      break;
    case "rules":
      data = { deposit: kop(body.data.deposit), cleaningFee: kop(body.data.cleaningFee), rules: body.data.rules || null, ...(body.data.reviewGift !== undefined ? { reviewGift: body.data.reviewGift } : {}), ...(body.data.videoChapters ? { videoChapters: body.data.videoChapters } : {}) };
      break;
    case "delivery": {
      const d = body.data;
      const point = d.lat !== null && d.lng !== null ? { lat: d.lat, lng: d.lng } : null;
      await setDeliveryGeo(bath.id, point, d.radiusKm);
      data = {
        selfPickup: d.selfPickup,
        baseAddress: d.baseAddress || null,
        zoneRadiusKm: point ? d.radiusKm : null,
        deliveryTariff: {
          baseFee: kop(d.tariff.baseFee),
          freeKm: d.tariff.freeKm,
          pricePerKm: kop(d.tariff.pricePerKm),
          nightSurcharge: kop(d.tariff.nightSurcharge),
        },
        deliveryWindows: sanitizeWindows(d.windows) as unknown as Prisma.InputJsonValue,
      };
      break;
    }
  }

  const updated = await prisma.bath.update({ where: { id: bath.id }, data });
  return NextResponse.json({ ok: true, warnings, bath: await bathView(updated) }, { headers: noStore });
}
