import { test } from "node:test";
import assert from "node:assert/strict";
import { cancellationBand, cancellationSchedule, computeCancellation } from "../src/orders/cancellation";
import {
  batherNet,
  batherPriceForNet,
  driverNet,
  ownerCommission,
  summarizePayout,
} from "../src/orders/commission";
import { assertTransition, canTransition, TransitionError } from "../src/orders/status";
import { rub } from "../src/money/money";

const delivery = new Date("2026-12-20T15:00:00+03:00");
const hoursBefore = (h: number) => new Date(delivery.getTime() - h * 3_600_000);

test("шкала отмены: границы 12 ч и 3 ч", () => {
  assert.equal(cancellationBand(delivery, hoursBefore(12.01)).band, "free");
  assert.equal(cancellationBand(delivery, hoursBefore(12)).band, "mid");
  assert.equal(cancellationBand(delivery, hoursBefore(3)).band, "mid");
  assert.equal(cancellationBand(delivery, hoursBefore(2.99)).band, "late");
  assert.equal(cancellationBand(delivery, hoursBefore(-1)).band, "late");
});

test("отмена 12–3 ч: 15 % заказа, 7,5 % владельцу + 7,5 % платформе", () => {
  const r = computeCancellation({ card: rub(20_000), certificate: 0, bonus: 0 }, delivery, hoursBefore(5));
  assert.equal(r.retained, rub(3_000));
  assert.equal(r.ownerShare, rub(1_500));
  assert.equal(r.platformShare, rub(1_500));
  assert.equal(r.refund, rub(17_000));
});

test("отмена меньше 3 ч: 30 %, пополам", () => {
  const r = computeCancellation({ card: rub(20_000), certificate: 0, bonus: 0 }, delivery, hoursBefore(1));
  assert.equal(r.retained, rub(6_000));
  assert.equal(r.ownerShare + r.platformShare, r.retained);
});

test("отмена больше 12 ч — возврат полностью", () => {
  const r = computeCancellation({ card: rub(15_000), certificate: rub(5_000), bonus: rub(1_000) }, delivery, hoursBefore(48));
  assert.equal(r.retained, 0);
  assert.deepEqual(r.refundBySource, { card: rub(15_000), certificate: rub(5_000), bonus: rub(1_000) });
});

test("возврат делится по источникам оплаты без потери копеек", () => {
  const r = computeCancellation({ card: 1_000_001, certificate: 333_333, bonus: 100_000 }, delivery, hoursBefore(4));
  const s = r.refundBySource;
  assert.equal(s.card + s.certificate + s.bonus, r.refund);
  assert.equal(r.refund + r.retained, r.orderTotal);
});

test("нечётное удержание: доли сходятся до копейки", () => {
  const r = computeCancellation({ card: 33_333, certificate: 0, bonus: 0 }, delivery, hoursBefore(4));
  assert.equal(r.retained, 5_000); // 15 % от 333,33 = 49,9995 → 50,00
  assert.equal(r.ownerShare + r.platformShare, r.retained);
});

test("даты границ для экрана заказа", () => {
  const s = cancellationSchedule(delivery, rub(20_000));
  assert.equal(s.freeUntil.toISOString(), new Date("2026-12-20T03:00:00+03:00").toISOString());
  assert.equal(s.midUntil.toISOString(), new Date("2026-12-20T12:00:00+03:00").toISOString());
  assert.equal(s.midRetained, rub(3_000));
  assert.equal(s.lateRetained, rub(6_000));
});

test("комиссии владельца по тарифам: 7 / 10 / 15 %", () => {
  assert.equal(ownerCommission(rub(20_000), "brand"), rub(1_400));
  assert.equal(ownerCommission(rub(20_000), "priority"), rub(2_000));
  assert.equal(ownerCommission(rub(20_000), "start"), rub(3_000));
});

test("водитель видит сумму за вычетом 10 %: 1 350 → 1 215 ₽", () => {
  assert.equal(driverNet(rub(1_350)), rub(1_215));
});

test("банщик: «вам после комиссии» и обратный расчёт", () => {
  assert.equal(batherNet(rub(5_000)), rub(4_500));
  const price = batherPriceForNet(rub(4_500));
  assert.equal(price, rub(5_000));
  for (const target of [1, 99, 12_345, 777_777]) {
    const p = batherPriceForNet(target);
    assert.ok(batherNet(p) >= target);
    assert.ok(batherNet(p - 1) < target);
  }
});

test("сводка выплат: начислено / удержано / итого", () => {
  const s = summarizePayout([
    { kind: "rent", amount: rub(20_000) },
    { kind: "extras", amount: rub(1_500) },
    { kind: "commission", amount: rub(3_225) },
    { kind: "driver_counter_price", amount: rub(200) },
    { kind: "referral", amount: rub(1_000) },
    { kind: "penalty", amount: rub(500) },
  ]);
  assert.equal(s.accrued, rub(22_500));
  assert.equal(s.withheld, rub(3_925));
  assert.equal(s.total, rub(18_575));
  assert.equal(s.byKind.rent, rub(20_000));
});

test("статусы заказа: допустимые и запрещённые переходы", () => {
  assert.ok(canTransition("awaiting_confirmation", "confirmed"));
  assert.ok(canTransition("returned", "completed"));
  assert.ok(!canTransition("completed", "cancelled"));
  assert.ok(!canTransition("at_client", "cancelled"));
  assert.throws(() => assertTransition("cancelled", "confirmed"), TransitionError);
});
