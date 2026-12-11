import { test } from "node:test";
import assert from "node:assert/strict";
import { consentBonusDue, repeatReminderDue, repeatReminderText, returningShare } from "../src/marketing/repeat";
import { DEFAULT_SETTINGS } from "../src/settings";
import { smsParts } from "../src/notify/smsGateways";

const now = new Date("2027-11-20T12:00:00Z");
const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000);
const base = { pickupAt: daysAgo(340), completed: true, marketingConsent: true, hasLaterOrder: false, alreadyReminded: false };

test("напоминание о повторном заказе: через 11 месяцев, только с согласием на рекламу", () => {
  assert.equal(repeatReminderDue(base, now), true);
  assert.equal(repeatReminderDue({ ...base, marketingConsent: false }, now), false, "без согласия — реклама запрещена (38-ФЗ)");
  assert.equal(repeatReminderDue({ ...base, completed: false }, now), false);
  assert.equal(repeatReminderDue({ ...base, hasLaterOrder: true }, now), false, "уже заказал снова");
  assert.equal(repeatReminderDue({ ...base, alreadyReminded: true }, now), false, "один раз на заказ");
  assert.equal(repeatReminderDue({ ...base, pickupAt: daysAgo(334) }, now), false, "рано");
  assert.equal(repeatReminderDue({ ...base, pickupAt: daysAgo(335) }, now), true);
  assert.equal(repeatReminderDue({ ...base, pickupAt: daysAgo(365) }, now), false, "старые заказы не трогаем");
  assert.equal(repeatReminderDue({ ...base, pickupAt: daysAgo(364) }, now), true);
});

test("текст напоминания: с названием, ссылкой и отпиской, не длиннее 2 SMS", () => {
  const t = repeatReminderText("Баня-бочка «Кедр» с панорамным окном и купелью на двоих", "https://gvidon.ru/account/orders");
  assert.match(t, /Снова: https:\/\/gvidon\.ru\/account\/orders/);
  assert.match(t, /Отписаться/);
  assert.ok(t.includes("…"), "длинное название обрезано");
  assert.ok(smsParts(t) <= 2);
});

test("бонус за согласие на рекламу — 300 ₽, один раз", () => {
  assert.equal(DEFAULT_SETTINGS.marketing.consentBonus, 30_000);
  assert.equal(consentBonusDue({ givingConsentNow: true, alreadyGotBonus: false, bonus: 30_000 }), 30_000);
  assert.equal(consentBonusDue({ givingConsentNow: true, alreadyGotBonus: true, bonus: 30_000 }), 0);
  assert.equal(consentBonusDue({ givingConsentNow: false, alreadyGotBonus: false, bonus: 30_000 }), 0);
  assert.equal(consentBonusDue({ givingConsentNow: true, alreadyGotBonus: false, bonus: 0 }), 0);
});

test("доля вернувшихся клиентов", () => {
  assert.deepEqual(returningShare([1, 2, 3, 1, 0]), { clients: 4, returning: 2, share: 0.5 });
  assert.deepEqual(returningShare([]), { clients: 0, returning: 0, share: 0 });
});
