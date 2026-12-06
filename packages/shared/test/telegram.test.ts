import { test } from "node:test";
import assert from "node:assert/strict";
import { busyRange, parseCallback, parseCommand } from "../src/telegram/bot";

const id = "0b5e6a2c-1f2d-4c3b-9a8e-7d6c5b4a3f21";

test("команды бота", () => {
  assert.deepEqual(parseCommand("/start abcDEF12_-x"), { kind: "start", code: "abcDEF12_-x" });
  assert.deepEqual(parseCommand("/start"), { kind: "start", code: null });
  assert.deepEqual(parseCommand("/start@GvidonBot"), { kind: "start", code: null });
  assert.deepEqual(parseCommand("/start bad!code"), { kind: "help" });
  assert.deepEqual(parseCommand("Занято"), { kind: "busy" });
  assert.deepEqual(parseCommand("/busy"), { kind: "busy" });
  assert.deepEqual(parseCommand("/stop"), { kind: "stop" });
  assert.deepEqual(parseCommand("привет"), { kind: "help" });
});

test("кнопки: только известные действия и корректные id", () => {
  assert.deepEqual(parseCallback(`c:${id}`), { kind: "confirm", orderId: id });
  assert.deepEqual(parseCallback(`r:${id}`), { kind: "reject", orderId: id });
  assert.deepEqual(parseCallback(`b:${id}`), { kind: "bath", bathId: id });
  assert.deepEqual(parseCallback(`d:${id}:2`), { kind: "busy", bathId: id, days: 2 });
  assert.equal(parseCallback(`d:${id}:9`), null);
  assert.equal(parseCallback(`x:${id}`), null);
  assert.equal(parseCallback(`c:${id}'; DROP`), null);
});

test("«занято» — с полуночи по Москве", () => {
  const r = busyRange(new Date("2026-12-10T22:30:00Z"), 2); // 01:30 МСК 11 декабря
  assert.equal(r.startsAt.toISOString(), "2026-12-10T21:00:00.000Z");
  assert.equal(r.endsAt.toISOString(), "2026-12-12T21:00:00.000Z");
});
