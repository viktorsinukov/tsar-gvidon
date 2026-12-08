import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSmsAero, parseSmsRu, smsAeroRequest, smsNumber, smsParts, smsRuRequest } from "../src/notify/smsGateways";

test("номер для SMS-шлюза", () => {
  assert.equal(smsNumber("+79001234567"), "79001234567");
  assert.equal(smsNumber("8 (900) 123-45-67"), "79001234567");
  assert.throws(() => smsNumber("+74951234567"));
  assert.throws(() => smsNumber("12345"));
});

test("части SMS: кириллица и латиница", () => {
  assert.equal(smsParts("Код входа: 123456"), 1);
  assert.equal(smsParts("а".repeat(70)), 1);
  assert.equal(smsParts("а".repeat(71)), 2);
  assert.equal(smsParts("a".repeat(160)), 1);
  assert.equal(smsParts("a".repeat(161)), 2);
});

test("SMS Aero: запрос и ответ", () => {
  const r = smsAeroRequest("+79001234567", "Код: 1", "GVIDON");
  assert.ok(r.url.startsWith("https://gate.smsaero.ru/v2/sms/send?"));
  const u = new URL(r.url);
  assert.equal(u.searchParams.get("number"), "79001234567");
  assert.equal(u.searchParams.get("text"), "Код: 1");
  assert.equal(u.searchParams.get("sign"), "GVIDON");
  assert.deepEqual(parseSmsAero({ success: true, data: { id: 42 } }), { ok: true, id: "42" });
  assert.deepEqual(parseSmsAero({ success: false, message: "Validation error." }), { ok: false, error: "Validation error." });
  assert.equal(parseSmsAero(null).ok, false);
});

test("SMS.ru: запрос и ответ", () => {
  const r = smsRuRequest("+79001234567", "Код: 1", "KEY", "");
  const f = new URLSearchParams(r.body);
  assert.equal(f.get("to"), "79001234567");
  assert.equal(f.get("json"), "1");
  assert.equal(f.get("from"), null);
  assert.deepEqual(parseSmsRu({ status: "OK", sms: { "79001234567": { status: "OK", sms_id: "000-1" } } }, "+79001234567"), { ok: true, id: "000-1" });
  assert.deepEqual(parseSmsRu({ status: "OK", sms: { "79001234567": { status: "ERROR", status_text: "Нет денег" } } }, "+79001234567"), { ok: false, error: "Нет денег" });
  assert.deepEqual(parseSmsRu({ status: "ERROR", status_text: "Неправильный api_id" }, "+79001234567"), { ok: false, error: "Неправильный api_id" });
});
