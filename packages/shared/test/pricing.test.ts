import { test } from "node:test";
import assert from "node:assert/strict";
import {
  dailyTotal,
  hourlyExceedsDay,
  quoteDaily,
  quoteHourly,
  rentalDays,
  type DailyPrices,
  type HourlyPricing,
} from "../src/pricing/rental";
import { DEFAULT_NIGHT, isNight, quoteDelivery, quoteLeg, type DeliveryTariff } from "../src/pricing/delivery";
import { MoneyError, rub } from "../src/money/money";

const prices: DailyPrices = { day1: rub(10_000), day2: rub(9_000), day3plus: rub(7_000) };

test("посуточно: ступени 1 / 2 / 3+ из ТЗ", () => {
  assert.equal(dailyTotal(prices, 1), rub(10_000));
  assert.equal(dailyTotal(prices, 2), rub(18_000));
  assert.equal(dailyTotal(prices, 3), rub(21_000));
  assert.equal(dailyTotal(prices, 7), rub(49_000));
});

test("неполные сутки округляются вверх", () => {
  const start = new Date("2026-12-20T12:00:00+03:00");
  assert.equal(rentalDays(start, new Date("2026-12-21T12:00:00+03:00")), 1);
  assert.equal(rentalDays(start, new Date("2026-12-21T13:00:00+03:00")), 2);
  assert.equal(quoteDaily(prices, start, new Date("2026-12-22T12:00:00+03:00")).total, rub(18_000));
  assert.throws(() => rentalDays(start, start), MoneyError);
});

const hourly: HourlyPricing = { minHours: 3, packagePrice: rub(4_500), extraHourPrice: rub(1_200), reducedHourPrice: rub(800) };

test("почасовая: пакет, доп. часы и сниженная цена с 5-го часа", () => {
  assert.equal(quoteHourly(prices, hourly, 3).total, rub(4_500));
  assert.equal(quoteHourly(prices, hourly, 4).total, rub(5_700)); // + 1 200
  assert.equal(quoteHourly(prices, hourly, 5).total, rub(6_500)); // + 800
  assert.equal(quoteHourly(prices, hourly, 6).total, rub(7_300));
});

test("почасовая никогда не дороже суток", () => {
  const q = quoteHourly(prices, hourly, 12); // 4500+1200+800*8 = 12 100 > 10 000
  assert.equal(q.total, rub(10_000));
  assert.equal(q.cappedToDay, true);
  assert.deepEqual(hourlyExceedsDay(prices, hourly), [10, 11, 12]);
});

test("свыше 12 часов — цена суток", () => {
  const q = quoteHourly(prices, hourly, 13);
  assert.equal(q.mode, "daily");
  assert.equal(q.total, rub(10_000));
});

test("почасовая: меньше минимального заказа — ошибка", () => {
  assert.throws(() => quoteHourly(prices, hourly, 2), MoneyError);
  assert.throws(() => quoteHourly(prices, { ...hourly, minHours: 7 }, 8), MoneyError);
});

test("почасовая без сниженной цены", () => {
  const q = quoteHourly(prices, { ...hourly, reducedHourPrice: null }, 6);
  assert.equal(q.total, rub(4_500 + 3 * 1_200));
});

const tariff: DeliveryTariff = { baseFee: 0, freeKm: 10, pricePerKm: rub(45), nightSurcharge: rub(1_000), ...DEFAULT_NIGHT };

test("доставка: бесплатные км и цена за км, км округляются вверх", () => {
  assert.equal(quoteLeg(tariff, 8, 12 * 60).total, 0);
  assert.equal(quoteLeg(tariff, 40, 12 * 60).total, rub(1_350)); // 30 км × 45 = 1 350 ₽ — пример из ТЗ
  assert.equal(quoteLeg(tariff, 40.2, 12 * 60).chargedKm, 31);
});

test("ночная надбавка, интервал через полночь", () => {
  assert.equal(isNight(23 * 60, tariff), true);
  assert.equal(isNight(7 * 60 + 59, tariff), true);
  assert.equal(isNight(8 * 60, tariff), false);
  assert.equal(isNight(21 * 60 + 59, tariff), false);
  assert.equal(quoteLeg(tariff, 40, 23 * 60).total, rub(2_350));
});

test("доставка и забор считаются отдельно; самовывоз бесплатно", () => {
  const q = quoteDelivery(tariff, { selfPickup: false, roadKm: 40, deliveryMinute: 12 * 60, pickupMinute: 23 * 60 });
  assert.equal(q.total, rub(1_350 + 2_350));
  assert.equal(quoteDelivery(tariff, { selfPickup: true }).total, 0);
});
