import { test } from "node:test";
import assert from "node:assert/strict";
import { localParts, quoteBath, ROAD_FACTOR, type BathPricing } from "../src/booking/quote";
import { rank } from "../src/booking/ranking";
import { haversineKm } from "../src/geo/geo";
import { findCity, suggestCities } from "../src/geo/cities";
import { rub } from "../src/money/money";

const allWeek = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, from: 9 * 60, to: 21 * 60 }));
const bath: BathPricing = {
  prices: { day1: rub(10_000), day2: rub(9_000), day3plus: rub(7_000) },
  hourly: { minHours: 3, packagePrice: rub(4_500), extraHourPrice: rub(1_200), reducedHourPrice: rub(800) },
  deposit: rub(10_000),
  tariff: { baseFee: 0, freeKm: 10, pricePerKm: rub(45), nightSurcharge: rub(1_000) },
  windows: allWeek,
  selfPickup: true,
};
const at = (s: string) => new Date(s);

test("местное время: день недели и минута по Москве", () => {
  assert.deepEqual(localParts(at("2026-12-19T09:30:00Z")), { weekday: 6, minute: 12 * 60 + 30 }); // суббота 12:30 МСК
  assert.deepEqual(localParts(at("2026-12-20T22:00:00Z")), { weekday: 1, minute: 60 }); // понедельник 01:00 МСК
});

test("сутки + доставка и забор по тарифу, залог отдельно", () => {
  const q = quoteBath(bath, { deliveryAt: at("2026-12-19T12:00:00+03:00"), pickupAt: at("2026-12-21T12:00:00+03:00"), selfPickup: false, straightKm: 30 / ROAD_FACTOR });
  assert.ok(q.ok);
  assert.equal(q.rental.total, rub(18_000));
  assert.equal(q.delivery?.total, rub(900)); // 30 км − 10 бесплатных = 20 × 45
  assert.equal(q.pickup?.total, rub(900));
  assert.equal(q.orderTotal, rub(19_800));
  assert.equal(q.deposit, rub(10_000));
});

test("вне окон — ночная надбавка; без надбавки — недоступно", () => {
  const q = quoteBath(bath, { deliveryAt: at("2026-12-19T23:00:00+03:00"), pickupAt: at("2026-12-20T12:00:00+03:00"), selfPickup: false, straightKm: 5 });
  assert.ok(q.ok);
  assert.equal(q.delivery?.night, true);
  assert.equal(q.delivery?.total, rub(1_000));
  assert.equal(q.pickup?.night, false);
  const strict = quoteBath({ ...bath, tariff: { ...bath.tariff, nightSurcharge: 0 } }, { deliveryAt: at("2026-12-19T23:00:00+03:00"), pickupAt: at("2026-12-20T12:00:00+03:00"), selfPickup: false, straightKm: 5 });
  assert.deepEqual(strict, { ok: false, reason: "outside_windows" });
});

test("до 12 часов — почасовая, если включена; меньше минимума — нельзя", () => {
  const q = quoteBath(bath, { deliveryAt: at("2026-12-19T12:00:00+03:00"), pickupAt: at("2026-12-19T17:00:00+03:00"), selfPickup: true, straightKm: null });
  assert.ok(q.ok);
  assert.equal(q.rental.mode, "hourly");
  assert.equal(q.rental.total, rub(6_500));
  assert.equal(q.deliveryTotal, 0);
  assert.deepEqual(quoteBath(bath, { deliveryAt: at("2026-12-19T12:00:00+03:00"), pickupAt: at("2026-12-19T14:00:00+03:00"), selfPickup: true, straightKm: null }), { ok: false, reason: "too_short" });
  const noHourly = quoteBath({ ...bath, hourly: null }, { deliveryAt: at("2026-12-19T12:00:00+03:00"), pickupAt: at("2026-12-19T17:00:00+03:00"), selfPickup: true, straightKm: null });
  assert.ok(noHourly.ok && noHourly.rental.mode === "daily" && noHourly.rental.total === rub(10_000));
});

test("допы входят в заказ; самовывоз — только если владелец разрешил", () => {
  const q = quoteBath(bath, { deliveryAt: at("2026-12-19T12:00:00+03:00"), pickupAt: at("2026-12-20T12:00:00+03:00"), selfPickup: true, straightKm: null, extras: [{ price: rub(500), qty: 2 }, { price: rub(3_500), qty: 1 }] });
  assert.ok(q.ok && q.extrasTotal === rub(4_500) && q.orderTotal === rub(14_500));
  assert.deepEqual(quoteBath({ ...bath, selfPickup: false }, { deliveryAt: at("2026-12-19T12:00:00+03:00"), pickupAt: at("2026-12-20T12:00:00+03:00"), selfPickup: true, straightKm: null }), { ok: false, reason: "self_pickup_unavailable" });
});

test("неверный и слишком длинный период", () => {
  assert.deepEqual(quoteBath(bath, { deliveryAt: at("2026-12-20T12:00:00Z"), pickupAt: at("2026-12-19T12:00:00Z"), selfPickup: true, straightKm: null }), { ok: false, reason: "invalid_period" });
  assert.deepEqual(quoteBath(bath, { deliveryAt: at("2026-12-01T12:00:00Z"), pickupAt: at("2027-01-15T12:00:00Z"), selfPickup: true, straightKm: null }), { ok: false, reason: "too_long" });
});

test("выдача: сначала уровень тарифа, сортировка внутри уровня", () => {
  const items = [
    { id: "a", tariff: "start" as const, total: 100, distanceKm: 1, steamCount: 50 },
    { id: "b", tariff: "brand" as const, total: 900, distanceKm: 40, steamCount: 1 },
    { id: "c", tariff: "priority" as const, total: 300, distanceKm: 5, steamCount: 3 },
    { id: "d", tariff: "brand" as const, total: 500, distanceKm: 60, steamCount: 9 },
  ];
  assert.deepEqual(rank(items, "price").map((x) => x.id), ["d", "b", "c", "a"]);
  assert.deepEqual(rank(items, "distance").map((x) => x.id), ["b", "d", "c", "a"]);
  assert.deepEqual(rank(items, "popular").map((x) => x.id), ["d", "b", "c", "a"]);
});

test("расстояние и справочник городов", () => {
  const moscow = findCity("Москва")!;
  const istra = findCity("истра")!;
  const km = haversineKm(moscow, istra);
  assert.ok(km > 45 && km < 52, `км: ${km}`);
  assert.equal(haversineKm(moscow, moscow), 0);
  assert.equal(suggestCities("ист")[0]?.name, "Истра");
  assert.equal(suggestCities("королев")[0]?.name, "Королёв");
  assert.ok(suggestCities("татарстан").length >= 5);
  assert.deepEqual(suggestCities("и"), []);
});

import { cityBySlug, citySlug, CITIES } from "../src/geo/cities";

test("адреса страниц городов уникальны и читаемы", () => {
  assert.equal(citySlug("Сергиев Посад"), "sergiev-posad");
  assert.equal(citySlug("Королёв"), "korolev");
  assert.equal(citySlug("Наро-Фоминск"), "naro-fominsk");
  const slugs = CITIES.map((c) => citySlug(c.name));
  assert.equal(new Set(slugs).size, slugs.length);
  assert.ok(slugs.every((s) => /^[a-z0-9-]+$/.test(s)));
  assert.equal(cityBySlug("istra")?.name, "Истра");
  assert.equal(cityBySlug("../etc"), null);
});

test("скидка на доставку чана тем же рейсом: 50 % и бесплатно", async () => {
  const { discountDelivery } = await import("../src/index");
  const q = { ok: true as const, rental: { mode: "daily" as const, units: 1, unitPrice: 200000, total: 200000 }, delivery: { km: 21, chargedKm: 11, night: false, total: 110000, at: new Date() }, pickup: { km: 21, chargedKm: 11, night: false, total: 110000, at: new Date() }, deliveryTotal: 220000, extrasTotal: 0, orderTotal: 420000, deposit: 0 };
  const half = discountDelivery(q as never, 50);
  assert.equal(half.deliveryTotal, 110000);
  assert.equal(half.orderTotal, 310000);
  assert.equal(discountDelivery(q as never, 100).deliveryTotal, 0);
  assert.equal(discountDelivery(q as never, 0), q);
});

test("окна привоза и забора раздельно: привоз 10–20, забор 9–21", async () => {
  const { inWindow, sanitizeWindows } = await import("../src/index");
  const ws = sanitizeWindows([
    { weekday: 1, from: 600, to: 1200, leg: "delivery" },
    { weekday: 1, from: 540, to: 1260, leg: "pickup" },
  ]);
  assert.equal(ws.length, 2);
  assert.equal(inWindow(ws, 1, 570, "delivery"), false);
  assert.equal(inWindow(ws, 1, 570, "pickup"), true);
  assert.equal(inWindow(ws, 1, 1230, "pickup"), true);
  assert.equal(inWindow(ws, 1, 1230, "delivery"), false);
  // Старые окна без вида — для обоих плеч
  assert.equal(inWindow(sanitizeWindows([{ weekday: 1, from: 600, to: 1200 }]), 1, 700, "pickup"), true);
});
