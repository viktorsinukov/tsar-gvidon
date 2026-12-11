/**
 * Демо-данные для показа сайта (GitHub Codespaces или localhost): владельцы с опубликованными банями,
 * клиент с заказами и отзывами, проверенный водитель, администратор с 2FA; второй этап — ещё владелец и бани,
 * водители, банщики и заказы во всех статусах: новая заявка, поиск водителя, рейсы, банщик с предложениями.
 *   DEMO_MODE=1 pnpm --filter @gvidon/web demo:seed
 * Работает только в демо-режиме и с локальным хранилищем. Повторный запуск ничего не дублирует.
 */
import { createHash, randomUUID } from "node:crypto";
import { bathArt, type ArtType } from "./demo-art";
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

async function user(phone: string, name: string, roles: ("client" | "owner" | "driver" | "bather")[]) {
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

/** Фото бани для демо: иллюстрация с баней нужного типа (scripts/demo-art.ts), без надписей. */
async function photo(ownerId: string, bathId: string, type: ArtType, n: number) {
  const data = await sharp(Buffer.from(bathArt(type, n))).webp({ quality: 82 }).toBuffer();
  const id = randomUUID();
  const key = `bath_photo/${ownerId}/art-${id}.webp`;
  await s3.send(new PutObjectCommand({ Bucket: e.S3_BUCKET!, Key: key, Body: data, ContentType: "image/webp" }));
  await prisma.mediaFile.create({ data: { id, ownerUserId: ownerId, bathId, kind: "bath_photo", storageKey: key, mime: "image/webp", bytes: data.length, sha256: createHash("sha256").update(data).digest("hex"), width: 1280, height: 853, position: n } });
}

/** Старые заглушки «демо-фото N» заменяем иллюстрациями (повторный запуск сида на уже заполненной базе). */
async function refreshPhotos(ownerId: string, bathId: string, type: ArtType) {
  const media = await prisma.mediaFile.findMany({ where: { bathId, kind: "bath_photo" }, select: { id: true, storageKey: true } });
  if (media.some((m) => m.storageKey.includes("/art-"))) return;
  if (media.length > 0) await prisma.mediaFile.deleteMany({ where: { id: { in: media.map((m) => m.id) } } });
  for (let i = 1; i <= 3; i++) await photo(ownerId, bathId, type, i);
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
  if (existing) {
    await refreshPhotos(ownerId, existing.id, b.type);
    return existing;
  }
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
  for (let i = 1; i <= 3; i++) await photo(ownerId, created.id, b.type, i);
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

/** CRM для показа: сделки во всех трёх воронках у демо-администратора, задачи и обращение в поддержку (без телефонов). */
async function crmDemo() {
  if (await prisma.crmDeal.findFirst({ where: { title: { startsWith: "[демо]" } } })) return console.log("Демо-данные CRM уже есть — пропускаю.");
  const admin = await prisma.user.findUnique({ where: { phone: "+79000000004" } });
  const anna = await prisma.user.findUnique({ where: { phone: "+79000000002" } });
  if (!admin) return;
  const pipes = await prisma.crmPipeline.findMany({ include: { stages: { orderBy: { sort: "asc" } } } });
  const byKey = (k: string) => pipes.find((p) => p.key === k);
  const items: { pipe: string; stage: number; title: string; contact: string; company?: string; amount?: number; status?: "won" | "lost"; reason?: string; daysInStage?: number }[] = [
    { pipe: "owners", stage: 1, title: "[демо] Бочки в Дмитрове", contact: "Сергей Парилов", daysInStage: 1 },
    { pipe: "owners", stage: 2, title: "[демо] Квадро-бани Руза", contact: "Алексей Жаров", daysInStage: 20 },
    { pipe: "owners", stage: 3, title: "[демо] Чаны в Наро-Фоминске", contact: "Марина Купелева", daysInStage: 3 },
    { pipe: "owners", stage: 6, title: "[демо] Баня на колёсах, Клин", contact: "Олег Каменкин", daysInStage: 2 },
    { pipe: "owners", stage: 3, title: "[демо] Бочка, Можайск", contact: "Пётр Дровников", status: "lost", reason: "Не хочет комиссию" },
    { pipe: "corporate", stage: 2, title: "[демо] Тимбилдинг ООО «Ромашка», 25 человек", contact: "Анна, HR", company: "ООО «Ромашка»", amount: 120000, daysInStage: 1 },
    { pipe: "corporate", stage: 4, title: "[демо] Новогодний корпоратив, турбаза «Сосны»", contact: "Дмитрий, директор базы", company: "Турбаза «Сосны»", amount: 260000, daysInStage: 12 },
    { pipe: "corporate", stage: 7, title: "[демо] День рождения компании «Вектор»", contact: "Елена, офис-менеджер", company: "ООО «Вектор»", amount: 85000, status: "won" },
    { pipe: "certificates", stage: 3, title: "[демо] Сертификаты к 23 февраля, 40 шт.", contact: "Ирина, HR", company: "АО «Север»", amount: 200000, daysInStage: 2 },
  ];
  for (const it of items) {
    const p = byKey(it.pipe);
    const st = p?.stages[it.stage - 1];
    if (!p || !st) continue;
    const contact = await prisma.crmContact.create({ data: { kind: it.company ? "company" : "person", name: it.contact, company: it.company ?? null, source: p.sources[0] ?? null, consentNote: "Демо-данные", ownerId: admin.id, createdBy: admin.id } });
    const changed = new Date(Date.now() - (it.daysInStage ?? 1) * DAY);
    const deal = await prisma.crmDeal.create({
      data: { pipelineId: p.id, stageId: st.id, contactId: contact.id, title: it.title, amountKopecks: it.amount ? it.amount * 100 : null, ownerId: admin.id, createdBy: admin.id, status: it.status ?? "open", lostReason: it.reason ?? null, stageChangedAt: changed, closedAt: it.status ? new Date() : null, source: p.sources[0] ?? null },
    });
    await prisma.crmActivity.create({ data: { dealId: deal.id, contactId: contact.id, authorId: admin.id, kind: "note", text: "Создано для демонстрации CRM" } });
    if (!it.status) {
      await prisma.crmTask.create({ data: { title: `Связаться: ${it.contact}`, kind: "call", dueAt: new Date(Date.now() + (it.daysInStage && it.daysInStage > 10 ? -DAY : DAY)), dealId: deal.id, contactId: contact.id, assigneeId: admin.id, createdBy: admin.id } });
    }
  }
  if (anna) {
    const t = await prisma.chatThread.findFirst({ where: { orderId: null, members: { some: { userId: anna.id, role: "support_user" } } } });
    const threadId = t?.id ?? (await prisma.chatThread.create({ data: { members: { create: [{ userId: anna.id, role: "support_user" }] } } })).id;
    await prisma.chatMessage.create({ data: { threadId, authorId: anna.id, text: "Здравствуйте! Можно ли перенести аренду на неделю позже?", source: "site" } });
  }
  console.log(`CRM: ${items.length} демо-сделок, задачи и обращение в поддержку.`);
}

async function main() {
  if (await prisma.user.findUnique({ where: { phone: "+79000000001" } })) console.log("Базовые демо-данные уже есть.");
  else await base();
  if (await prisma.user.findUnique({ where: { phone: "+79000000006" } })) console.log("Второй этап демо-данных уже есть — пропускаю.");
  else await roles();
  await crmDemo();
  // Рекламная ссылка для раздела «Реклама» в админке (код фиксированный — повторный запуск не плодит дубли)
  await prisma.adCampaign.upsert({ where: { code: "demo2026" }, update: {}, create: { code: "demo2026", title: "[демо] Яндекс Директ — Подмосковье" } });
  // Иллюстрации вместо старых заглушек «демо-фото N» у всех демо-бань (повторный запуск на заполненной базе)
  const demoBaths = await prisma.bath.findMany({ where: { owner: { phone: { startsWith: "+7900000000" } } }, select: { id: true, ownerId: true, type: true } });
  for (const b of demoBaths) await refreshPhotos(b.ownerId, b.id, (["barrel", "quadro", "on_wheels", "hot_tub"].includes(b.type) ? b.type : "barrel") as ArtType);
}

async function base() {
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

/** Заказ с точкой адреса (для ленты водителей и банщиков), рейсами и строкой банщика. */
async function liveOrder(o: {
  clientId: string;
  ownerId: string;
  bath: { id: string; title: string };
  status: "awaiting_confirmation" | "confirmed" | "in_transit" | "at_client" | "cancelled" | "completed";
  days: number;
  hour?: number;
  rent: number;
  delivery: number;
  place: string;
  bather?: { hours: number; adults: number; kids: number };
  trips?: { leg: "delivery" | "pickup"; status: "searching" | "assigned" | "done"; driverId?: string }[];
  cancelReason?: string;
}) {
  const city = findCity(o.place.split(",")[0]!)!;
  const day0 = Math.floor((Date.now() + o.days * DAY) / DAY) * DAY;
  const deliveryAt = new Date(day0 + ((o.hour ?? 12) - 3) * 3_600_000);
  const pickupAt = new Date(deliveryAt.getTime() + DAY);
  const rent = rub(o.rent);
  const del = rub(o.delivery);
  const lines: Prisma.OrderLineCreateWithoutOrderInput[] = [
    { kind: "rent", title: "Аренда, 1 сут.", quantity: 1, unitPrice: rent, total: rent },
    { kind: "delivery", title: "Доставка и забор", quantity: 1, unitPrice: del, total: del },
  ];
  if (o.bather) lines.push({ kind: "bather", title: `Банщик: ${o.bather.hours} ч, ${o.bather.adults} взр.${o.bather.kids ? `, ${o.bather.kids} дет.` : ""} — заявка`, quantity: 1, unitPrice: 0, total: 0, meta: o.bather });
  const confirmed = o.status !== "awaiting_confirmation";
  const created = await prisma.order.create({
    data: {
      clientId: o.clientId,
      bathId: o.bath.id,
      status: o.status,
      addressText: o.place,
      deliveryAt,
      pickupAt,
      rentTotal: rent,
      deliveryTotal: del,
      extrasTotal: 0,
      orderTotal: rent + del,
      deposit: rub(10000),
      confirmBy: new Date(Math.max(Date.now() + 6 * 3_600_000, deliveryAt.getTime() - 2 * DAY)),
      cancelReason: o.cancelReason ?? null,
      lines: { create: lines },
      events: {
        create: [
          { actorId: o.clientId, type: "created", toStatus: "awaiting_confirmation" as const },
          ...(confirmed ? [{ actorId: o.ownerId, type: "confirmed", toStatus: "confirmed" as const }] : []),
          ...(confirmed && o.status !== "confirmed" ? [{ actorId: o.ownerId, type: o.status, toStatus: o.status }] : []),
        ],
      },
      trips: o.trips ? { create: o.trips.map((t) => ({ leg: t.leg, status: t.status, amount: Math.round(del / 2), driverId: t.driverId ?? null, price: t.driverId ? Math.round(del / 2) : null, assignedAt: t.driverId ? new Date() : null })) } : undefined,
    },
  });
  await prisma.$executeRaw`UPDATE orders SET address_point = ST_SetSRID(ST_MakePoint(${city.lng + 0.02}, ${city.lat + 0.01}), 4326)::geography WHERE id = ${created.id}::uuid`;
  await prisma.chatThread.create({
    data: {
      orderId: created.id,
      members: { create: [{ userId: o.clientId, role: "client" }, { userId: o.ownerId, role: "owner" }, ...(o.trips?.flatMap((t) => (t.driverId ? [{ userId: t.driverId, role: "driver" as const }] : [])) ?? []).filter((m, i, a) => a.findIndex((x) => x.userId === m.userId) === i)] },
      messages: { create: [{ text: `Заявка №${created.number} на «${o.bath.title}».` }, { authorId: o.clientId, text: "Здравствуйте! Подъезд к участку — по грунтовке, прицеп пройдёт." }] },
    },
  });
  if (o.status !== "cancelled" && o.status !== "completed") await prisma.calendarBlock.create({ data: { bathId: o.bath.id, kind: "service_order", startsAt: deliveryAt, endsAt: pickupAt, orderId: created.id } });
  if (o.trips?.length) await prisma.orderPacking.create({ data: { orderId: created.id, checked: ["k0", "k1", "k2", "s0"], deliveryBy: o.trips.some((t) => t.leg === "delivery") ? "portal" : "self", pickupBy: o.trips.some((t) => t.leg === "pickup") ? "portal" : "self" } });
  return { ...created, city, deliveryAt };
}

/** Второй этап: ещё владелец, водители, банщики и живые заказы — чтобы проверить все кабинеты. */
async function roles() {
  const ivan = (await prisma.user.findUnique({ where: { phone: "+79000000001" } }))!;
  const anna = (await prisma.user.findUnique({ where: { phone: "+79000000002" } }))!;
  const petr = (await prisma.user.findUnique({ where: { phone: "+79000000003" } }))!;
  const andrey = await user("+79000000006", "Андрей Соколов", ["client", "bather"]);
  const irina = await user("+79000000007", "Ирина Волкова", ["client", "bather"]);
  const mikhail = await user("+79000000008", "Михаил Жаров", ["client", "bather"]);
  const sergey = await user("+79000000009", "Сергей Печников", ["client", "owner"]);
  const pakhomov = await user("+79000000010", "Андрей Пахомов", ["client", "driver"]);
  const dmitry = await user("+79000000011", "Дмитрий Новичков", ["client", "driver"]);
  const maria = await user("+79000000012", "Мария Гостева", ["client"]);

  await prisma.partnerProfile.upsert({ where: { userId: sergey.id }, create: { userId: sergey.id, legalForm: "sole_proprietor", inn: "500100732259", status: "verified", offerVersion: "2026-12-06", offerAcceptedAt: new Date(), tariff: "priority" }, update: {} });

  const istra = findCity("Истра")!;
  for (const [u, status, onLine, radius, exp] of [
    [pakhomov, "verified", true, 60, 9],
    [dmitry, "pending", false, 40, 3],
  ] as const) {
    await prisma.driverProfile.upsert({ where: { userId: u.id }, create: { userId: u.id, legalForm: "self_employed", inn: "500100732259", cityName: istra.name, baseLat: istra.lat, baseLng: istra.lng, radiusKm: radius, hasBE: true, experienceYears: exp, rulesAcceptedAt: new Date(), status, onLine }, update: {} });
  }
  for (const [d, brand, model, plate, status] of [
    [pakhomov, "Kia", "Sorento", "А123ВС750", "verified"],
    [dmitry, "Lada", "Niva Travel", "В456ОР150", "pending"],
  ] as const) {
    const id = randomUUID();
    await prisma.vehicle.create({ data: { id, driverId: d.id, kind: "car", brand, model, year: 2020, plate, color: "серый", vinEnc: new Uint8Array(encryptField(ring, "XWEPH81BDK0001234", `vin:${id}`)), vinLast4: "1234", towbar: true, socket: true, maxTrailerKg: 2000, drive: "awd", osagoUntil: new Date(Date.now() + 120 * DAY), status } });
  }
  await prisma.vehicle.create({ data: { driverId: pakhomov.id, kind: "trailer", brand: "МЗСА", model: "817711", year: 2019, plate: "ЕА452150", maxTrailerKg: 750, status: "verified" } });

  const services = [
    { title: "Классическое парение, 1 человек", priceFrom: 2500 },
    { title: "Банщик на весь вечер, 3 ч", priceFrom: 7500 },
    { title: "Медовое / солевое парение", priceFrom: 3500 },
    { title: "Мягкое парение для новичков и пожилых", priceFrom: 2500 },
  ];
  for (const [u, title, exp, about] of [
    [andrey, "Банщик-пармейстер", 7, "Парю 7 лет, учился в школе парения. Классика с дубом и берёзой, мягкое парение для новичков."],
    [irina, "Пармейстер, аромапарение", 5, "Аромапарение и парение для девушек. Привожу травы, масла, скрабы."],
    [mikhail, "Банщик", 12, "Жёсткий пар для любителей, можжевельник и эвкалипт. Работаю с компаниями."],
  ] as const) {
    await prisma.batherProfile.create({ data: { userId: u.id, title, cityName: istra.name, baseLat: istra.lat, baseLng: istra.lng, radiusKm: 50, experienceYears: exp, about, services, brings: ["Свои веники (дуб, берёза, эвкалипт)", "Травы и эфирные масла", "Шапки и подстилки"], onLine: true } });
  }

  const more: [string, BathSeed][] = [
    [ivan.id, { title: "Бочка «Ладья»", type: "barrel", city: "Истра", capacity: 4, prices: [8500, 7500, 6500], deposit: 10000, description: "Классическая бочка из сосны: парилка и предбанник, печь с баком.", colors: ["#2f3b1d", "#8a7a2b"] }],
    [sergey.id, { title: "Мобильная баня «Кедр»", type: "on_wheels", city: "Красногорск", capacity: 6, prices: [12500, 11500, 10000], deposit: 12000, description: "Баня на прицепе с панорамным окном — ставим за 20 минут.", colors: ["#3b2414", "#c9962f"] }],
    [sergey.id, { title: "Квадро «Окно»", type: "quadro", city: "Химки", capacity: 8, prices: [15000, 13500, 12000], deposit: 15000, description: "Квадро-баня с большим окном в парилке и террасой на 6 человек.", colors: ["#15263b", "#4a8fb5"] }],
    [sergey.id, { title: "Чан «Подмосковный»", type: "hot_tub", city: "Красногорск", capacity: 6, prices: [7000, 6500, 6000], deposit: 7000, description: "Чан на дровах с гидромассажем — для компании до 6 человек.", colors: ["#0e3b3b", "#4a8f8f"] }],
    [sergey.id, { title: "Бочка «Звенигородская»", type: "barrel", city: "Звенигород", capacity: 4, prices: [9500, 8500, 7500], deposit: 10000, description: "Бочка с комнатой отдыха и окном на парилке.", colors: ["#2b1d0e", "#6b4a2b"] }],
  ];
  const baths = [];
  for (const [ownerId, b] of more) baths.push(await bath(ownerId, b));
  const [ladya, kedr, okno] = baths;
  const skazka = (await prisma.bath.findFirst({ where: { ownerId: ivan.id, title: "Кедровая бочка «Сказка»" } }))!;

  // Ивану: новая заявка с банщиком — сводка 5.0 показывает таймер «Подтвердить / Отклонить»
  await liveOrder({ clientId: maria.id, ownerId: ivan.id, bath: ladya!, status: "awaiting_confirmation", days: 4, rent: 8500, delivery: 900, place: "Истра, СНТ «Истра-2», уч. 12", bather: { hours: 3, adults: 4, kids: 0 } });
  // Подтверждён, доставку и забор ищут водители портала — видно в ленте Андрея Пахомова и Петра
  await liveOrder({ clientId: maria.id, ownerId: ivan.id, bath: skazka, status: "confirmed", days: 6, hour: 11, rent: 9000, delivery: 2400, place: "Истра, д. Павловская Слобода", trips: [{ leg: "delivery", status: "searching" }, { leg: "pickup", status: "searching" }] });
  await liveOrder({ clientId: anna.id, ownerId: sergey.id, bath: okno!, status: "confirmed", days: 3, hour: 14, rent: 15000, delivery: 3200, place: "Красногорск, ул. Лесная, 14", trips: [{ leg: "pickup", status: "searching" }] });
  // Рейсы Андрея Пахомова: доставка и забор, календарь и лист погрузки
  await liveOrder({ clientId: anna.id, ownerId: ivan.id, bath: ladya!, status: "confirmed", days: 2, hour: 10, rent: 8500, delivery: 1800, place: "Истра, Снегири, ул. Дачная, 3", trips: [{ leg: "delivery", status: "assigned", driverId: pakhomov.id }, { leg: "pickup", status: "assigned", driverId: pakhomov.id }] });
  await liveOrder({ clientId: maria.id, ownerId: sergey.id, bath: kedr!, status: "confirmed", days: 2, hour: 15, rent: 12500, delivery: 2600, place: "Красногорск, Новопетровское, Садовая 8", trips: [{ leg: "delivery", status: "assigned", driverId: pakhomov.id }, { leg: "pickup", status: "assigned", driverId: petr.id }] });
  // Баня у клиента прямо сейчас (Пётр заберёт)
  await liveOrder({ clientId: anna.id, ownerId: sergey.id, bath: okno!, status: "at_client", days: 0, hour: 9, rent: 15000, delivery: 3000, place: "Химки, ул. Победы, 5", trips: [{ leg: "delivery", status: "done", driverId: petr.id }, { leg: "pickup", status: "assigned", driverId: petr.id }] });
  // Отменённый заказ — для фильтров и истории
  await liveOrder({ clientId: maria.id, ownerId: ivan.id, bath: skazka, status: "cancelled", days: 15, rent: 9000, delivery: 900, place: "Истра", cancelReason: "Клиент передумал" });

  // Анне: подтверждённый заказ с банщиком — открыта заявка, два предложения мастеров
  const withBather = await liveOrder({ clientId: anna.id, ownerId: ivan.id, bath: skazka, status: "confirmed", days: 13, hour: 12, rent: 9000, delivery: 900, place: "Истра, ул. Советская, 1", bather: { hours: 3, adults: 2, kids: 1 } });
  const at = new Date(withBather.deliveryAt.getTime() + 60 * 60_000);
  const req = await prisma.batherRequest.create({ data: { orderId: withBather.id, clientId: anna.id, hours: 3, adults: 2, kids: 1, at, place: "Истра", lat: withBather.city.lat, lng: withBather.city.lng, expiresAt: new Date(at.getTime() - DAY) } });
  await prisma.batherOffer.create({ data: { requestId: req.id, batherId: andrey.id, price: rub(7500), includes: ["3 часа, вся компания", "Классическое парение каждому", "Свои веники дуб + берёза"], message: "Приеду к 13:00, когда баня прогреется." } });
  await prisma.batherOffer.create({ data: { requestId: req.id, batherId: irina.id, price: rub(8200), includes: ["Аромапарение", "Скраб и мёд", "Травяной чай"], message: "Возьму всё с собой, от вас — только баня." } });

  // Банщик Андрей: состоявшийся выезд с отзывом и начислением
  const past = await liveOrder({ clientId: maria.id, ownerId: ivan.id, bath: skazka, status: "completed", days: -6, hour: 12, rent: 9000, delivery: 900, place: "Истра, д. Котово", bather: { hours: 2, adults: 3, kids: 0 } });
  const preq = await prisma.batherRequest.create({ data: { orderId: past.id, clientId: maria.id, hours: 2, adults: 3, kids: 0, at: new Date(past.deliveryAt.getTime() + 3_600_000), place: "Истра", status: "done", expiresAt: past.deliveryAt } });
  const off = await prisma.batherOffer.create({ data: { requestId: preq.id, batherId: andrey.id, price: rub(6000), includes: ["2 часа, 3 гостя", "Классическое парение"], status: "accepted" } });
  await prisma.batherRequest.update({ where: { id: preq.id }, data: { acceptedOfferId: off.id } });
  await prisma.batherReview.create({ data: { offerId: off.id, batherId: andrey.id, clientId: maria.id, rating: 5, text: "Отличный пар, всё объяснил, никакой спешки.", reply: "Спасибо! Ждём снова." } });
  await prisma.ledgerEntry.createMany({
    data: [
      { recipientId: andrey.id, orderId: past.id, kind: "steam", amount: BigInt(rub(6000)), idempotencyKey: `bather:${off.id}:steam` },
      { recipientId: andrey.id, orderId: past.id, kind: "commission", amount: BigInt(rub(600)), idempotencyKey: `bather:${off.id}:commission` },
    ],
  });
  console.log(`Второй этап: ${baths.length} бань, банщики, водители и заказы во всех статусах.`);
}

main()
  .catch((err) => {
    console.error(err instanceof Prisma.PrismaClientKnownRequestError ? `${err.code}: ${err.message}` : err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
