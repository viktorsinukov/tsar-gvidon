import { test } from "node:test";
import assert from "node:assert/strict";
import { counterPriceDiff, driverSettlement, navigatorUrl, vehicleFits } from "../src/drivers/rules";
import { driverNet } from "../src/orders/commission";
import { summarizePayout } from "../src/orders/commission";
import { rub } from "../src/money/money";

const car = { kind: "car" as const, towbar: true, maxTrailerKg: 2000, verified: true };

test("подходит ли машина под баню", () => {
  assert.ok(vehicleFits(1500, [car]));
  assert.ok(vehicleFits(null, [car]));
  assert.ok(!vehicleFits(2500, [car]));
  assert.ok(!vehicleFits(1000, [{ ...car, towbar: false }]));
  assert.ok(!vehicleFits(1000, [{ ...car, verified: false }]));
  assert.ok(!vehicleFits(1000, [{ ...car, kind: "trailer" }]));
  assert.ok(!vehicleFits(1000, []));
});

test("водитель получает цену рейса за вычетом 10 %: 1 350 → 1 215", () => {
  const e = driverSettlement("order:o1:trip:delivery", rub(1_350));
  assert.equal(summarizePayout(e).total, rub(1_215));
  assert.equal(summarizePayout(e).total, driverNet(rub(1_350)));
});

test("встречная цена: разница удерживается у владельца, клиент не доплачивает", () => {
  assert.deepEqual(counterPriceDiff("k", rub(810), rub(1_000)), { kind: "driver_counter_price", amount: rub(190), key: "k:counter" });
  assert.equal(counterPriceDiff("k", rub(810), rub(810)), null);
  assert.equal(counterPriceDiff("k", rub(810), rub(700)), null);
});

test("ссылка в навигатор", () => {
  assert.equal(navigatorUrl({ lat: 55.9, lng: 36.8 }, { lat: 55.7, lng: 36.85 }), "https://yandex.ru/maps/?rtext=55.9,36.8~55.7,36.85&rtt=auto");
});
