import { test } from "node:test";
import assert from "node:assert/strict";
import { batherMaySeeHealth, healthFormExpired } from "../src/legal/health";

const now = new Date("2026-12-20T12:00:00Z");
const hour = 3_600_000;
const at = (h: number) => new Date(now.getTime() + h * hour);

test("анкету видит только выбранный мастер по активной заявке", () => {
  assert.equal(batherMaySeeHealth({ requestStatus: "accepted", at: at(5), viewerIsChosenBather: true }, now), true);
  assert.equal(batherMaySeeHealth({ requestStatus: "accepted", at: at(5), viewerIsChosenBather: false }, now), false);
  assert.equal(batherMaySeeHealth({ requestStatus: "open", at: at(5), viewerIsChosenBather: true }, now), false);
  for (const st of ["done", "closed", "cancelled"]) assert.equal(batherMaySeeHealth({ requestStatus: st, at: at(5), viewerIsChosenBather: true }, now), false);
});

test("через сутки после начала парения анкета мастеру уже не показывается", () => {
  assert.equal(batherMaySeeHealth({ requestStatus: "accepted", at: at(-23), viewerIsChosenBather: true }, now), true);
  assert.equal(batherMaySeeHealth({ requestStatus: "accepted", at: at(-25), viewerIsChosenBather: true }, now), false);
});

test("удаление: закрытые, отменённые, завершённые и прошедшие больше суток назад", () => {
  assert.equal(healthFormExpired({ requestStatus: "open", at: at(48) }, now), false);
  assert.equal(healthFormExpired({ requestStatus: "accepted", at: at(-23) }, now), false);
  assert.equal(healthFormExpired({ requestStatus: "accepted", at: at(-25) }, now), true);
  for (const st of ["done", "closed", "cancelled"]) assert.equal(healthFormExpired({ requestStatus: st, at: at(48) }, now), true);
});
