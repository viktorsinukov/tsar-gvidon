import { test } from "node:test";
import assert from "node:assert/strict";
import { BRAND_ITEMS, BRAND_CATEGORIES, brandActions, brandFree, brandItem } from "../src/index";

test("каталог фирменных допов: 36 позиций, коды уникальны, у каждой есть категория", () => {
  assert.equal(BRAND_ITEMS.length, 36);
  assert.equal(new Set(BRAND_ITEMS.map((i) => i.code)).size, 36);
  const cats = new Set(BRAND_CATEGORIES.map((c) => c.id));
  for (const i of BRAND_ITEMS) assert.ok(cats.has(i.category), i.code);
  assert.equal(brandItem("pool")?.price, 1_490_000);
  assert.equal(brandItem("nope"), null);
});

test("кнопки фирменных допов зависят от тарифа и состояния", () => {
  assert.deepEqual(brandActions(false, null), { place: false, hide: false, buy: false, more: false });
  assert.equal(brandActions(true, null).buy, true);
  assert.equal(brandActions(true, "arrived").place, true);
  assert.equal(brandActions(true, "processing").place, false);
  assert.equal(brandActions(true, "placed").hide, true);
  assert.equal(brandActions(true, "hidden").place, true);
});

test("свободно на даты: пересекающиеся заказы занимают штуки", () => {
  const d = (s: string) => new Date(s);
  const busy = [{ from: d("2026-12-20T09:00:00Z"), to: d("2026-12-21T11:00:00Z"), qty: 2 }];
  assert.equal(brandFree(4, busy, d("2026-12-20T12:00:00Z"), d("2026-12-21T12:00:00Z")), 2);
  assert.equal(brandFree(4, busy, d("2026-12-22T12:00:00Z"), d("2026-12-23T12:00:00Z")), 4);
  assert.equal(brandFree(1, busy, d("2026-12-19T12:00:00Z"), d("2026-12-20T12:00:00Z")), 0);
});
