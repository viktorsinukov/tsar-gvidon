import { test } from "node:test";
import assert from "node:assert/strict";
import { innMatchesLegalForm, isValidInn } from "../src/partners/inn";
import { sanitizeChecklist, sanitizeKit } from "../src/baths/catalog";
import { missingForSubmit, type BathDraft } from "../src/baths/readiness";
import { formatHHMM, inWindow, parseHHMM, sanitizeWindows } from "../src/baths/windows";
import { rub } from "../src/money/money";

test("ИНН: контрольные цифры", () => {
  assert.ok(isValidInn("7707083893")); // организация, 10 цифр
  assert.ok(isValidInn("500100732259")); // физлицо, 12 цифр
  assert.ok(!isValidInn("7707083894"));
  assert.ok(!isValidInn("500100732258"));
  assert.ok(!isValidInn("0000000000"));
  assert.ok(!isValidInn("77070838"));
  assert.ok(!isValidInn("77070838931"));
  assert.ok(!isValidInn("77070838a3"));
});

test("ИНН соответствует правовому статусу", () => {
  assert.ok(innMatchesLegalForm("7707083893", "llc"));
  assert.ok(!innMatchesLegalForm("7707083893", "sole_proprietor"));
  assert.ok(innMatchesLegalForm("500100732259", "self_employed"));
  assert.ok(!innMatchesLegalForm("500100732259", "llc"));
});

test("чек-лист и комплект очищаются от неизвестных значений", () => {
  // Старый формат (список ключей) переводится в новые пункты; мусор отбрасывается
  assert.deepEqual(sanitizeChecklist({ main: ["steam_room", "x", "steam_room"], evil: ["a"], stove: "no" }), { main: { steam_dressing: "" } });
  assert.deepEqual(sanitizeChecklist({ main: ["wood_stove"] }), { stove: { stove: "дровяная" } });
  assert.deepEqual(sanitizeChecklist({ stove: { hot_tank: " 50 л ", rocket: "x" }, main: { site_size: "3 × 6 м" } }), { stove: { hot_tank: "50 л" }, main: { site_size: "3 × 6 м" } });
  assert.deepEqual(sanitizeChecklist(null), {});
  assert.deepEqual(
    sanitizeKit([{ item: "brooms", qty: 4 }, { item: "brooms", qty: 2 }, { item: "rocket", qty: 1 }, { item: "hats", qty: 0 }, { item: "oils", qty: 2.5 }]),
    [{ item: "brooms", label: "Веник", qty: "4 шт", note: "" }],
  );
  assert.deepEqual(sanitizeKit([{ item: "firewood", qty: "2 мешка", note: "берёзовые" }, { item: "custom-1", label: "Гамак", qty: "1 шт" }, { item: "custom-2", qty: "1" }]), [
    { item: "firewood", label: "Дрова", qty: "2 мешка", note: "берёзовые" },
    { item: "custom-1", label: "Гамак", qty: "1 шт", note: "" },
  ]);
});

test("окна доставки", () => {
  const w = sanitizeWindows([
    { weekday: 6, from: 600, to: 1200 },
    { weekday: 1, from: 540, to: 1260 },
    { weekday: 8, from: 0, to: 60 },
    { weekday: 2, from: 900, to: 800 },
    { weekday: 3, from: "9", to: 20 },
  ]);
  assert.deepEqual(w, [{ weekday: 1, from: 540, to: 1260 }, { weekday: 6, from: 600, to: 1200 }]);
  assert.ok(inWindow(w, 1, 540));
  assert.ok(!inWindow(w, 1, 1260));
  assert.ok(!inWindow(w, 2, 700));
  assert.equal(parseHHMM("09:30"), 570);
  assert.equal(parseHHMM("24:00"), 1440);
  assert.equal(parseHHMM("25:00"), null);
  assert.equal(formatHHMM(570), "09:30");
});

const ready: BathDraft = {
  title: "Бочка у озера",
  type: "barrel",
  year: 2023,
  capacity: 6,
  prices: { day1: rub(10_000), day2: rub(9_000), day3plus: rub(7_000) },
  hourly: null,
  photos: 3,
  deposit: rub(10_000),
  cleaningFee: 0,
  selfPickup: false,
  hasBasePoint: true,
  zoneRadiusKm: 50,
  deliveryWindows: 7,
};

test("готовая баня проходит проверку перед модерацией", () => {
  assert.deepEqual(missingForSubmit(ready), []);
});

test("чего не хватает — по шагам мастера", () => {
  const m = missingForSubmit({ ...ready, title: "Ба", photos: 1, year: null, deposit: null, hasBasePoint: false });
  assert.deepEqual(
    m.map((x) => `${x.step}:${x.field}`),
    ["basics:title", "basics:photos", "inside:year", "rules:deposit", "delivery:delivery"],
  );
  assert.deepEqual(missingForSubmit({ ...ready, hasBasePoint: false, selfPickup: true }), []);
});
