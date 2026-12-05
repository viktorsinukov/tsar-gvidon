import { test } from "node:test";
import assert from "node:assert/strict";
import { allocate, formatRub, MoneyError, percentOf, rub, sum } from "../src/money/money";

test("rub() переводит рубли в копейки", () => {
  assert.equal(rub(1350), 135_000);
  assert.equal(rub(0.1 + 0.2), 30);
});

test("percentOf: 10 % от 1 350 ₽ = 135 ₽", () => {
  assert.equal(percentOf(135_000, 1_000), 13_500);
});

test("percentOf округляет половину вверх до копейки", () => {
  assert.equal(percentOf(5, 1_000), 1); // 0,5 коп → 1
  assert.equal(percentOf(4, 1_000), 0); // 0,4 коп → 0
  assert.equal(percentOf(333, 750), 25); // 24,975 → 25
});

test("percentOf отвергает дробные суммы и неверные ставки", () => {
  assert.throws(() => percentOf(10.5, 100), MoneyError);
  assert.throws(() => percentOf(-1, 100), MoneyError);
  assert.throws(() => percentOf(100, 10_001), MoneyError);
  assert.throws(() => percentOf(100, 7.5), MoneyError);
});

test("allocate не теряет копейки", () => {
  const parts = allocate(100, [1, 1, 1]);
  assert.deepEqual(parts, [34, 33, 33]);
  assert.equal(sum(parts), 100);
  assert.deepEqual(allocate(0, [0, 0]), [0, 0]);
  assert.deepEqual(allocate(1000, [3, 0, 1]), [750, 0, 250]);
  assert.throws(() => allocate(1, [0, 0]), MoneyError);
});

test("allocate: случайные суммы всегда сходятся", () => {
  for (let i = 0; i < 500; i++) {
    const amount = Math.floor(Math.random() * 10_000_000);
    const w = [Math.floor(Math.random() * 1e6), Math.floor(Math.random() * 1e6), Math.floor(Math.random() * 1e6) + 1];
    assert.equal(sum(allocate(amount, w)), amount);
  }
});

test("formatRub", () => {
  assert.equal(formatRub(1_234_567), "12 345,67 ₽");
  assert.equal(formatRub(1_000_000), "10 000 ₽");
  assert.equal(formatRub(-50_000), "−500 ₽");
});
