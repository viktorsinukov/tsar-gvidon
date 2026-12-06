import { test } from "node:test";
import assert from "node:assert/strict";
import { canReportNoDelivery, driverPenalty, driverWithdrawOutcome, replacementWindow } from "../src/orders/breach";

const t = (s: string) => new Date(s);

test("«не привезли» — через час после доставки и только до подписи акта выдачи", () => {
  const at = t("2026-12-10T09:00:00Z");
  assert.equal(canReportNoDelivery("confirmed", at, t("2026-12-10T09:59:00Z")), false);
  assert.equal(canReportNoDelivery("confirmed", at, t("2026-12-10T10:00:00Z")), true);
  assert.equal(canReportNoDelivery("in_transit", at, t("2026-12-10T12:00:00Z")), true);
  assert.equal(canReportNoDelivery("at_client", at, t("2026-12-10T12:00:00Z")), false);
});

test("замена: исходные даты, если успеваем; иначе сдвиг на ближайший час через 3 ч с той же длительностью", () => {
  const d = t("2026-12-10T09:00:00Z");
  const p = t("2026-12-11T09:00:00Z");
  assert.deepEqual(replacementWindow(d, p, t("2026-12-10T05:00:00Z")), { deliveryAt: d, pickupAt: p, shifted: false });
  const w = replacementWindow(d, p, t("2026-12-10T08:20:00Z"));
  assert.equal(w.shifted, true);
  assert.equal(w.deliveryAt.toISOString(), "2026-12-10T12:00:00.000Z");
  assert.equal(w.pickupAt.toISOString(), "2026-12-11T12:00:00.000Z");
});

test("отказ водителя: за сутки бесплатно, позже — штраф 5 000 ₽, после второго срыва блокировка", () => {
  const trip = t("2026-12-10T09:00:00Z");
  assert.deepEqual(driverWithdrawOutcome(trip, t("2026-12-09T09:00:00Z"), 0), { penalty: 0, noShowCount: 0, block: false });
  assert.deepEqual(driverWithdrawOutcome(trip, t("2026-12-09T09:00:01Z"), 0), { penalty: 500_000, noShowCount: 1, block: false });
  assert.deepEqual(driverWithdrawOutcome(trip, t("2026-12-10T08:00:00Z"), 1), { penalty: 500_000, noShowCount: 2, block: true });
  assert.deepEqual(driverPenalty("k", 500_000), { kind: "penalty", amount: 500_000, key: "k" });
});
