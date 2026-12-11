import { test } from "node:test";
import assert from "node:assert/strict";
import { billingMonth, breachPenalty, cancelShare, lastClosedPeriod, ownerSettlement, periodByIndex, periodOf } from "../src/money/settlement";
import { ownerNetForOrder, summarizePayout } from "../src/orders/commission";
import { rank } from "../src/booking/ranking";
import { adLanding, decideAttach, inviterKind, shareLinks, welcomeBonusTo } from "../src/referral/rules";
import { rub } from "../src/money/money";

test("начисления владельцу: аренда + допы + доставка − комиссия по тарифу − 10 % с доставки", () => {
  const o = { id: "o1", rent: rub(18_000), extras: rub(2_000), delivery: rub(1_800), ownerDelivers: true };
  const start = ownerSettlement(o, "start");
  assert.deepEqual(start.map((e) => [e.kind, e.amount]), [["rent", rub(18_000)], ["extras", rub(2_000)], ["delivery_leg", rub(1_800)], ["commission", rub(3_000)], ["commission", rub(180)]]);
  assert.equal(summarizePayout(start).total, rub(18_620)); // 21 800 − 15 % от 20 000 − 10 % от 1 800
  // Доставку вёз водитель портала — у владельца комиссии с доставки нет (она в расчёте водителя)
  assert.equal(summarizePayout(ownerSettlement({ ...o, delivery: 0, ownerDelivers: false }, "start")).total, rub(17_000));
  assert.equal(ownerNetForOrder({ rent: rub(18_000), extras: rub(2_000), delivery: rub(1_800) }, "start"), rub(18_620));
  assert.equal(ownerSettlement(o, "priority").find((e) => e.kind === "commission")?.amount, rub(2_000));
  assert.equal(ownerSettlement(o, "brand").find((e) => e.kind === "commission")?.amount, rub(1_400));
  assert.ok(ownerSettlement({ ...o, extras: 0 }, "start").every((e) => e.kind !== "extras"));
  // ключи идемпотентности уникальны по заказу и виду
  assert.equal(new Set(start.map((e) => e.key)).size, start.length);
});

test("доля при отмене и штраф за срыв", () => {
  assert.deepEqual(cancelShare("o2", rub(3_000)), { kind: "cancel_share", amount: rub(1_500), key: "order:o2:cancel_share" });
  assert.equal(cancelShare("o3", 0), null);
  assert.equal(breachPenalty("o4", rub(20_000)).amount, rub(3_000));
});

test("периоды выплат по 14 дней", () => {
  const p = periodOf(new Date("2026-12-06T12:00:00+03:00"));
  assert.ok(p.start <= new Date("2026-12-06T12:00:00+03:00") && p.end > new Date("2026-12-06T12:00:00+03:00"));
  assert.equal(p.end.getTime() - p.start.getTime(), 14 * 86_400_000);
  assert.equal(periodByIndex(0).start.toISOString(), "2026-01-04T21:00:00.000Z"); // пн 5 января 00:00 МСК
  assert.equal(lastClosedPeriod(new Date("2026-12-06T12:00:00+03:00")).end.getTime(), p.start.getTime());
  assert.equal(billingMonth(new Date("2026-12-31T22:30:00Z")), "2027-01"); // уже январь по Москве
});

test("«Поднять в поиске» — выше внутри своего уровня, но не выше уровня тарифа", () => {
  const items = [
    { id: "a", tariff: "start" as const, total: 100, distanceKm: 1, steamCount: 0 },
    { id: "b", tariff: "start" as const, total: 900, distanceKm: 1, steamCount: 0, boosted: true },
    { id: "c", tariff: "priority" as const, total: 500, distanceKm: 1, steamCount: 0 },
  ];
  assert.deepEqual(rank(items, "price").map((x) => x.id), ["c", "b", "a"]);
});

test("рефералы: нельзя пригласить себя, метка живёт 30 дней, вид пригласившего", () => {
  const now = new Date("2026-12-06T12:00:00Z");
  assert.deepEqual(decideAttach({ inviterId: "u1", newUserId: "u2", visitedAt: new Date("2026-11-20T12:00:00Z"), now }), { attach: true });
  assert.deepEqual(decideAttach({ inviterId: "u1", newUserId: "u1", visitedAt: now, now }), { attach: false, reason: "self" });
  assert.deepEqual(decideAttach({ inviterId: "u1", newUserId: "u2", visitedAt: new Date("2026-10-01T12:00:00Z"), now }), { attach: false, reason: "expired" });
  assert.deepEqual(decideAttach({ inviterId: null, newUserId: "u2", visitedAt: now, now }), { attach: false, reason: "unknown_code" });
  assert.equal(inviterKind(["client"]), "client");
  assert.equal(inviterKind(["client", "owner"]), "partner");
  const links = shareLinks("https://gvidon.ru/r/ABC2345");
  assert.ok(links.telegram.startsWith("https://t.me/share/url?url=https%3A%2F%2Fgvidon.ru%2Fr%2FABC2345"));
  assert.ok(links.whatsapp.includes("ABC2345"));
});

test("бонус за нового клиента — одному и не больше 1 000 ₽: приглашение важнее рекламы", () => {
  assert.equal(welcomeBonusTo({ referred: true, adCampaignActive: false }), "inviter");
  assert.equal(welcomeBonusTo({ referred: true, adCampaignActive: true }), "inviter");
  assert.equal(welcomeBonusTo({ referred: false, adCampaignActive: true }), "client");
  assert.equal(welcomeBonusTo({ referred: false, adCampaignActive: false }), null);
  assert.ok(!shareLinks("https://gvidon.ru/r/ABC2345").telegram.includes("1%20000"));
});

test("рекламная ссылка: своя страница и метки UTM/yclid, чужое — отбрасываем", () => {
  const q = (s: string) => adLanding(new URLSearchParams(s));
  assert.equal(q(""), "/?ad=1");
  assert.equal(q("to=/korporativy&utm_source=yandex&utm_campaign=msk&yclid=123&evil=1"), "/korporativy?ad=1&utm_source=yandex&utm_campaign=msk&yclid=123");
  assert.equal(q("to=/arenda-bani/moskva"), "/arenda-bani/moskva?ad=1");
  // Открытый редирект и чужие адреса — на главную
  for (const bad of ["//evil.com", "//evilcom", "https://evil.com", "/\\evil.com", "/../admin", "korporativy", "/a?b=1", "/Korporativy"]) assert.equal(q(`to=${encodeURIComponent(bad)}`), "/?ad=1", bad);
  // Метку ad подделать нельзя, длинные значения отбрасываем
  assert.equal(q("ad=0&utm_term=" + "x".repeat(201)), "/?ad=1");
  assert.equal(q("utm_source=a&utm_source=b"), "/?ad=1&utm_source=a", "одна метка — одно значение");
});
