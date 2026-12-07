/**
 * Демо-данные для показа сайта (GitHub Codespaces или localhost): владельцы с опубликованными банями,
 * клиент с заказами и отзывами, проверенный водитель, администратор с 2FA.
 *   DEMO_MODE=1 pnpm --filter @gvidon/web demo:seed
 * Работает только в демо-режиме и с локальным хранилищем. Повторный запуск ничего не дублирует.
 */
import { createHash, randomUUID } from "node:crypto";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import sharp from "sharp";
import { prisma, Prisma } from "@gvidon/db";
import { findCity } from "@gvidon/shared";
import { encryptField, generateReferralCode, generateTotpSecret, parseKeyring } from "@gvidon/shared/server";

const e = process.env;
if (e.DEMO_MODE !== "1") {
  console.error("Только для демо-режима: DEMO_MODE=1");
  process.exit(2);
}
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(e.S3_ENDPOINT ?? "")) {
  console.error("Только с локальным хранилищем");
  process.exit(2);
}

const s3 = new S3Client({ endpoint: e.S3_ENDPOINT, region: e.S3_REGION ?? "ru-central1", forcePathStyle: true, credentials: { accessKeyId: e.S3_ACCESS_KEY_ID!, secretAccessKey: e.S3_SECRET_ACCESS_KEY! } });
const ring = parseKeyring(e.DATA_ENCRYPTION_KEYS ?? "");
const DAY = 86_400_000;
const rub = (r: number) => r * 100;

async function user(phone: string, name: string, roles: ("client" | "owner" | "driver")[]) {
  const existing = await prisma.user.findUnique({ where: { phone } });
  if (existing) return existing;
  return prisma.user.create({
    data: {
      phone,
      name,
      referralCode: generateReferralCode(),
      roles: { create: roles.map((role) => ({ role })) },
      consents: { create: (["terms", "privacy", "personal_data"] as const).map((kind) => ({ kind, version: "2026-12-05" })) },
    },
  });
}

/** Фото-заглушка: градиент в фирменных цветах с названием бани. */
async function photo(ownerId: string, bathId: string, title: string, n: number, colors: [string, string]) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="853"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${colors[0]}"/><stop offset="1" stop-color="${colors[1]}"/></linearGradient></defs><rect width="1280" height="853" fill="url(#g)"/><text x="640" y="400" font-family="DejaVu Serif, serif" font-size="64" fill="#f5efe3" text-anchor="middle">${title.replace(/[<&]/g, "")}</text><text x="640" y="480" font-family="DejaVu Sans, sans-serif" font-size="32" fill="#c9962f" text-anchor="middle">демо-фото ${n}</text></svg>`;
  const data = await sharp(Buffer.from(svg)).webp({ quality: 80 }).toBuffer();
  const id = randomUUID();
  const key = `bath_photo/${ownerId}/${id}.webp`;
  await s3.send(new PutObjectCommand({ Bucket: e.S3_BUCKET!, Key: key, Body: data, ContentType: "image/webp" }));
  await prisma.mediaFile.create({ data: { id, ownerUserId: ownerId, bathId, kind: "bath_photo", storageKey: key, mime: "image/webp", bytes: data.length, sha256: createHash("sha256").update(data).digest("hex"), width: 1280, height: 853, position: n } });
}

interface BathSeed {
  title: string;
  type: "barrel" | "quadro" | "on_wheels" | "hot_tub";
  city: string;
  capacity: number;
  prices: [number, number, number];
  deposit: number;
  description: string;
  colors: [string, string];
}

async function bath(ownerId: string, b: BathSeed) {
  const existing = await prisma.bath.findFirst({ where: { ownerId, title: b.title } });
  if (existing) return existing;
  const city = findCity(b.city)!;
  const created = await prisma.bath.create({
    data: {
      ownerId,
      title: b.title,
      type: b.type,
      status: "published",
      year: 2024,
      capacity: b.capacity,
      sizeText: b.type === "barrel" ? "Ø 2,2 м × 4 м" : "2,3 × 5 м",
      material: "кедр",
      weightKg: 1200,
      description: b.description,
      checklist: {
        main: { steam_dressing: "", site_size: "3 × 6 м", access: "легковая с прицепом" },
        stove: { stove: "дровяная", hot_tank: "50 л", stones: "габбро-диабаз", warmup: "≈ 1 час", thermometer: "", sand_timer: "" },
        power: { led: "", battery_light: "аккумулятор", needs_220: "для зарядки", extension: "25 м" },
        water: { bucket: "окатиться холодной", drain: "", plunge_near: "за доп. плату" },
        comfort: { benches: "2 яруса", bench_outside: "", table_hangers: "", music: "Bluetooth", porch: "" },
        safety: { extinguisher: "", stove_guard: "", first_aid: "" },
      },
      kit: [
        { item: "brooms", qty: "1 шт", note: "запаренный, можно заменить на дубовый" },
        { item: "firewood", qty: "2 мешка", note: "хватит на ≈ 5 часов парения" },
        { item: "kindling", qty: "1 пачка", note: "лучина, брикеты для розжига" },
        { item: "hats", qty: "4 шт", note: "войлок" },
        { item: "mats", qty: "4 шт", note: "лён" },
        { item: "oils", qty: "3 вида", note: "эвкалипт, пихта, мята" },
        { item: "ladles", qty: "1 + 1", note: "дерево" },
      ],
      reviewGift: "discount10",
      priceDay1: rub(b.prices[0]),
      priceDay2: rub(b.prices[1]),
      priceDay3plus: rub(b.prices[2]),
      deposit: rub(b.deposit),
      cleaningFee: rub(2000),
      rules: "Не оставляйте печь без присмотра. Курение в бане запрещено. Дрова — только из комплекта.",
      baseAddress: `${city.name}, стоянка владельца`,
      zoneRadiusKm: 60,
      deliveryTariff: { baseFee: 0, freeKm: 10, pricePerKm: rub(45), nightSurcharge: rub(1000) },
      deliveryWindows: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, from: 9 * 60, to: 21 * 60 })),
      selfPickup: b.type === "hot_tub",
      submittedAt: new Date(),
      publishedAt: new Date(),
    },
  });
  await prisma.$executeRaw`
    UPDATE baths SET
      base_point = ST_SetSRID(ST_MakePoint(${city.lng}, ${city.lat}), 4326)::geography,
      delivery_zone = ST_Multi(ST_Buffer(ST_SetSRID(ST_MakePoint(${city.lng}, ${city.lat}), 4326)::geography, ${60_000})::geometry)::geography
    WHERE id = ${created.id}::uuid`;
  for (let i = 1; i <= 3; i++) await photo(ownerId, created.id, b.title, i, b.colors);
  return created;
}

async function order(clientId: string, ownerId: string, bathId: string, bathTitle: string, opts: { status: "completed" | "confirmed"; daysFromNow: number; rent: number; review?: { rating: number; text: string; reply?: string } }) {
  const deliveryAt = new Date(Math.floor((Date.now() + opts.daysFromNow * DAY) / DAY) * DAY + 9 * 3_600_000); // 12:00 МСК
  const pickupAt = new Date(deliveryAt.getTime() + DAY);
  const rent = rub(opts.rent);
  const o = await prisma.order.create({
    data: {
      clientId,
      bathId,
      status: opts.status,
      addressText: "Демо-адрес клиента",
      deliveryAt,
      pickupAt,
      rentTotal: rent,
      deliveryTotal: 0,
      extrasTotal: 0,
      orderTotal: rent,
      deposit: rub(10000),
      confirmBy: new Date(deliveryAt.getTime() - 2 * DAY),
      lines: { create: [{ kind: "rent", title: "Аренда, 1 сут.", quantity: 1, unitPrice: rent, total: rent }] },
      events: { create: [{ actorId: clientId, type: "created", toStatus: "awaiting_confirmation" }, { actorId: ownerId, type: "confirmed", toStatus: "confirmed" }, ...(opts.status === "completed" ? [{ actorId: ownerId, type: "completed", toStatus: "completed" as const }] : [])] },
    },
  });
  await prisma.chatThread.create({
    data: {
      orderId: o.id,
      members: { create: [{ userId: clientId, role: "client" }, { userId: ownerId, role: "owner" }] },
      messages: { create: [{ text: `Заявка №${o.number} на «${bathTitle}» подтверждена.` }, { authorId: clientId, text: "Здравствуйте! Можно привезти к 12:00?" }, { authorId: ownerId, text: "Да, будем к 12:00. Дрова и веники уже в комплекте." }] },
    },
  });
  if (opts.status === "confirmed") await prisma.calendarBlock.create({ data: { bathId, kind: "service_order", startsAt: deliveryAt, endsAt: pickupAt, orderId: o.id } });
  if (opts.review) {
    await prisma.review.create({ data: { orderId: o.id, bathId, clientId, rating: opts.review.rating, text: opts.review.text, reply: opts.review.reply ?? null, repliedAt: opts.review.reply ? new Date() : null } });
    await prisma.bath.update({ where: { id: bathId }, data: { steamCount: { increment: 1 } } });
  }
  return o;
}

async function main() {
  if (await prisma.user.findUnique({ where: { phone: "+79000000001" } })) {
    console.log("Демо-данные уже есть — пропускаю.");
    return;
  }
  const ivan = await user("+79000000001", "Иван Банников", ["client", "owner"]);
  const olga = await user("+79000000005", "Ольга Парова", ["client", "owner"]);
  const anna = await user("+79000000002", "Анна Клиентова", ["client"]);
  const petr = await user("+79000000003", "Пётр Возилов", ["client", "driver"]);
  const admin = await user("+79000000004", "Администратор", ["client"]);

  for (const [u, inn] of [
    [ivan, "500100732259"],
    [olga, "500100732259"],
  ] as const)
    await prisma.partnerProfile.upsert({ where: { userId: u.id }, create: { userId: u.id, legalForm: "self_employed", inn, status: "verified", offerVersion: "2026-12-06", offerAcceptedAt: new Date() }, update: {} });

  // Иван — тариф «Бренд» и услуга «Показ допов»: чан виден под баней с кнопкой «Заказать»
  await prisma.partnerProfile.update({ where: { userId: ivan.id }, data: { tariff: "brand" } });
  await prisma.ownerService.upsert({ where: { ownerId_code: { ownerId: ivan.id, code: "show_extras" } }, create: { ownerId: ivan.id, code: "show_extras" }, update: { active: true } });

  const istra = findCity("Истра")!;
  await prisma.driverProfile.upsert({
    where: { userId: petr.id },
    create: { userId: petr.id, legalForm: "self_employed", inn: "500100732259", cityName: istra.name, baseLat: istra.lat, baseLng: istra.lng, radiusKm: 80, hasBE: true, experienceYears: 12, rulesAcceptedAt: new Date(), status: "verified", onLine: true },
    update: {},
  });
  const vid = randomUUID();
  await prisma.vehicle.create({ data: { id: vid, driverId: petr.id, kind: "car", brand: "УАЗ", model: "Патриот", year: 2021, plate: "А777АА50", vinEnc: new Uint8Array(encryptField(ring, "XTT316300M1234567", `vin:${vid}`)), vinLast4: "4567", towbar: true, socket: true, maxTrailerKg: 2500, drive: "awd", osagoUntil: new Date(Date.now() + 200 * DAY), status: "verified" } });

  await prisma.staffMember.upsert({ where: { userId_role: { userId: admin.id, role: "admin" } }, create: { userId: admin.id, role: "admin" }, update: {} });
  await prisma.staffSecondFactor.upsert({ where: { userId: admin.id }, create: { userId: admin.id, secretEnc: new Uint8Array(encryptField(ring, generateTotpSecret(), `staff_totp:${admin.id}`)), confirmedAt: new Date() }, update: {} });

  const baths: [string, BathSeed][] = [
    [ivan.id, { title: "Кедровая бочка «Сказка»", type: "barrel", city: "Истра", capacity: 4, prices: [9000, 8000, 7000], deposit: 10000, description: "Уютная бочка из кедра на 4 человека: парилка, предбанник и терраса. Привезём, подключим и заберём.", colors: ["#15263b", "#2f5d50"] }],
    [ivan.id, { title: "Квадро «Богатырь»", type: "quadro", city: "Звенигород", capacity: 8, prices: [14000, 12500, 11000], deposit: 15000, description: "Просторная квадро-баня для компании до 8 человек, с панорамным окном и комнатой отдыха.", colors: ["#2b1d0e", "#c9962f"] }],
    [ivan.id, { title: "Банный чан на прицепе", type: "hot_tub", city: "Истра", capacity: 6, prices: [2000, 2000, 1800], deposit: 5000, description: "Чан на дровах под открытым небом — привезём вместе с баней одним рейсом.", colors: ["#0e3b3b", "#2f5d50"] }],
    [ivan.id, { title: "Баня на колёсах «Гвидон»", type: "on_wheels", city: "Одинцово", capacity: 6, prices: [12000, 11000, 10000], deposit: 12000, description: "Полноценная баня на собственном прицепе: ставим даже на неровную площадку.", colors: ["#3b2414", "#8a5a2b"] }],
    [olga.id, { title: "Чан «Южный»", type: "hot_tub", city: "Краснодар", capacity: 6, prices: [8000, 7500, 7000], deposit: 8000, description: "Горячий чан на дровах под открытым небом. Есть самовывоз.", colors: ["#0e3b3b", "#1f6f6f"] }],
    [olga.id, { title: "Бочка «Морской бриз»", type: "barrel", city: "Сочи", capacity: 4, prices: [10000, 9000, 8000], deposit: 10000, description: "Бочка с видом на горы: привезём на виллу или базу отдыха.", colors: ["#123a5a", "#4a8fb5"] }],
    [olga.id, { title: "Квадро «Казанское»", type: "quadro", city: "Казань", capacity: 8, prices: [13000, 12000, 10500], deposit: 15000, description: "Большая квадро-баня с террасой — для праздников и корпоративов.", colors: ["#2a1530", "#6b3a75"] }],
  ];
  const created = [];
  for (const [ownerId, b] of baths) created.push(await bath(ownerId, b));

  await prisma.ownerExtra.createMany({
    data: [
      { ownerId: ivan.id, category: "brooms", title: "Берёзовый", note: "классика, мягкий", price: rub(500) },
      { ownerId: ivan.id, category: "brooms", title: "Дубовый", note: "плотный, держит жар", price: rub(600) },
      { ownerId: ivan.id, category: "brooms", title: "Эвкалиптовый", note: "для дыхания", price: rub(700) },
      { ownerId: ivan.id, category: "brooms", title: "Можжевеловый", note: "колючий, для опытных", price: rub(800) },
      { ownerId: ivan.id, category: "herbs_oils", title: "Набор масел, 3 вида", note: "эвкалипт, пихта, мята", price: rub(800) },
      { ownerId: ivan.id, category: "herbs_oils", title: "Запарка из трав", note: "чабрец, мята, ромашка", price: rub(300) },
      { ownerId: ivan.id, category: "textile", title: "Банный комплект", note: "простыня, полотенце, шапка, тапочки", price: rub(600) },
      { ownerId: ivan.id, category: "textile", title: "Халат", note: "на человека", price: rub(300) },
      { ownerId: ivan.id, category: "tub", title: "Травяной сбор в чан", note: "ромашка, мята, чабрец", price: rub(1000) },
      { ownerId: ivan.id, category: "firewood_site", title: "Растопим к приезду", note: "баня горячая к нужному времени", price: rub(1000) },
      { ownerId: ivan.id, category: "firewood_site", title: "Шатёр-навес 3 × 3 м", note: "с установкой", price: rub(2500) },
      { ownerId: ivan.id, category: "tea", title: "Самовар или термос с чаем", note: "на компанию", price: rub(1000) },
      { ownerId: olga.id, category: "herbs_oils", title: "Травяной сбор для пара", note: "мешочек", price: rub(400) },
      { ownerId: olga.id, category: "tea", title: "Чай из самовара", note: "на компанию", price: rub(700) },
    ],
  });

  const [skazka, bogatyr, , , yuzhny] = created;
  await order(anna.id, ivan.id, skazka!.id, skazka!.title, { status: "completed", daysFromNow: -20, rent: 9000, review: { rating: 5, text: "Привезли вовремя, баня жаркая и чистая. Обязательно закажем ещё!", reply: "Спасибо, ждём снова!" } });
  await order(petr.id, ivan.id, skazka!.id, skazka!.title, { status: "completed", daysFromNow: -12, rent: 9000, review: { rating: 4, text: "Хорошая бочка, только веников бы побольше." } });
  await order(anna.id, ivan.id, bogatyr!.id, bogatyr!.title, { status: "completed", daysFromNow: -8, rent: 14000, review: { rating: 5, text: "Отмечали день рождения — места хватило всем." } });
  await order(anna.id, olga.id, yuzhny!.id, yuzhny!.title, { status: "completed", daysFromNow: -5, rent: 8000, review: { rating: 5, text: "Чан под звёздами — восторг." } });
  await order(anna.id, ivan.id, bogatyr!.id, bogatyr!.title, { status: "confirmed", daysFromNow: 5, rent: 14000 });

  // Фирменные допы Ивана (тариф «Бренд») — как в прототипе 5.8: размещённые, в пути, в обработке, скрытые.
  const soon = new Date(Date.now() + 10 * DAY);
  const stock: [string, number, number, "placed" | "awaiting" | "processing" | "arrived" | "hidden", Date | null][] = [
    ["pool", 1, 1500, "placed", null],
    ["kupel", 1, 1000, "placed", null],
    ["lamzak", 4, 300, "placed", null],
    ["tent", 1, 2500, "awaiting", soon],
    ["garland", 2, 500, "processing", null],
    ["sup", 1, 1500, "arrived", null],
    ["grill", 2, 1000, "placed", null],
    ["neon", 1, 800, "hidden", null],
  ];
  for (const [itemCode, qty, rent, status, arrivesOn] of stock) {
    await prisma.ownerBrandStock.create({ data: { ownerId: ivan.id, itemCode, qty, rent: rub(rent), status, arrivesOn, tags: status === "placed" ? Array.from({ length: qty }, (_, i) => `TG-${itemCode.toUpperCase()}-${i + 1}`) : [] } });
  }
  // Занято вне платформы (Авито, свои клиенты) — коричневые клетки календаря на сводке.
  await prisma.calendarBlock.create({ data: { bathId: skazka!.id, kind: "own_order", startsAt: new Date(Date.now() + 9 * DAY), endsAt: new Date(Date.now() + 11 * DAY), note: "Свой клиент, по телефону" } });

  await prisma.$executeRaw`INSERT INTO ledger_entries (id, recipient_id, order_id, kind, amount, idempotency_key) SELECT gen_random_uuid(), ${ivan.id}::uuid, o.id, 'rent', o.rent_total, 'demo:' || o.id FROM orders o JOIN baths b ON b.id = o.bath_id WHERE b.owner_id = ${ivan.id}::uuid AND o.status = 'completed' ON CONFLICT DO NOTHING`;
  console.log(`Демо-данные созданы: ${created.length} бань, 5 аккаунтов.`);
}

main()
  .catch((err) => {
    console.error(err instanceof Prisma.PrismaClientKnownRequestError ? `${err.code}: ${err.message}` : err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
