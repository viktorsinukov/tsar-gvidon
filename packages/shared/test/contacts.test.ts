import { test } from "node:test";
import assert from "node:assert/strict";
import { canRevealPhone, maskPhone, normalizeRuPhone, phoneForViewer } from "../src/contacts/phone";
import { CHAT_PLACEHOLDER, filterContacts } from "../src/contacts/chatFilter";
import { isValidVin, normalizeVin } from "../src/contacts/vin";

test("нормализация российских мобильных номеров", () => {
  assert.equal(normalizeRuPhone("+7 (912) 345-67-14"), "+79123456714");
  assert.equal(normalizeRuPhone("89123456714"), "+79123456714");
  assert.equal(normalizeRuPhone("9123456714"), "+79123456714");
  assert.equal(normalizeRuPhone("+7 495 123-45-67"), null); // городской
  assert.equal(normalizeRuPhone("12345"), null);
  assert.equal(normalizeRuPhone("9".repeat(100)), null);
});

test("маска телефона как в ТЗ", () => {
  assert.equal(maskPhone("+79123456714"), "+7 9•• •••-••-14");
  assert.equal(maskPhone("garbage"), "•••");
});

test("телефон открывается ровно за 3 часа до доставки", () => {
  const delivery = new Date("2026-12-20T15:00:00+03:00");
  assert.equal(canRevealPhone(new Date("2026-12-20T11:59:59+03:00"), delivery), false);
  assert.equal(canRevealPhone(new Date("2026-12-20T12:00:00+03:00"), delivery), true);
  const v = phoneForViewer("+79123456714", new Date("2026-12-19T12:00:00+03:00"), delivery);
  assert.deepEqual(v, { phone: "+7 9•• •••-••-14", revealed: false });
});

test("фильтр чата скрывает номера в разных записях", () => {
  for (const msg of [
    "звоните 8 912 345 67 14",
    "мой +7(912)345-67-14",
    "89123456714",
    "8-912-345-67-14 после обеда",
    "восемь девять один два три четыре пять шесть семь",
  ]) {
    const r = filterContacts(msg);
    assert.ok(r.filtered, `не отфильтровано: ${msg}`);
    assert.ok(!/\d{7,}/.test(r.text.replace(/\D/g, "")), `остались цифры: ${r.text}`);
  }
});

test("фильтр чата скрывает ссылки, почту и ники", () => {
  for (const msg of [
    "пишите в tg @banya_ivan",
    "https://t.me/banya_ivan",
    "t.me/banya_ivan",
    "wa.me/79123456714",
    "почта ivan.banya@mail.ru",
    "смотрите наш сайт banya-ivan.ru",
    "вотсап по тому же",
  ]) {
    const r = filterContacts(msg);
    assert.ok(r.filtered, `не отфильтровано: ${msg}`);
    assert.ok(r.text.includes(CHAT_PLACEHOLDER));
  }
});

test("обычные сообщения не трогаем", () => {
  for (const msg of [
    "Будем в 15:00, нас 6 человек",
    "Сколько стоит чан на 2 дня? 3 500 ₽ устроит",
    "Адрес: Лесная 12, корпус 3",
    "Спасибо, всё отлично!",
  ]) {
    const r = filterContacts(msg);
    assert.equal(r.filtered, false, `лишнее срабатывание: ${msg} → ${r.text}`);
  }
});

test("VIN: 17 символов без I, O, Q", () => {
  assert.equal(isValidVin("XTA21150064123456"), true);
  assert.equal(isValidVin("xta 2115 0064 123456"), true);
  assert.equal(normalizeVin("xta-21150064123456"), "XTA21150064123456");
  assert.equal(isValidVin("XTA2115006412345"), false); // 16
  assert.equal(isValidVin("XTA21150064I23456"), false); // I
  assert.equal(isValidVin("XTA21150O64123456"), false); // O
});

import { sniffImage } from "../src/media/sniff";

test("тип файла определяется по содержимому", () => {
  assert.equal(sniffImage(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0])), "image/jpeg");
  assert.equal(sniffImage(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), "image/png");
  assert.equal(sniffImage(new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 ")), "image/webp");
  assert.equal(sniffImage(new TextEncoder().encode("<html><script>alert(1)</script>")), null);
  assert.equal(sniffImage(new TextEncoder().encode("MZ\x90\0")), null); // .exe
  assert.equal(sniffImage(new Uint8Array()), null);
});
