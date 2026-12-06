import { test } from "node:test";
import assert from "node:assert/strict";
import { buildFunnel, isHumanAgent, mskDay } from "../src/analytics/funnel";

test("боты не считаются", () => {
  assert.equal(isHumanAgent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36"), true);
  assert.equal(isHumanAgent("Mozilla/5.0 (Linux; Android 14) YaBrowser/24.1 Mobile Safari/537.36"), true);
  assert.equal(isHumanAgent("Mozilla/5.0 (compatible; YandexBot/3.0; +http://yandex.com/bots)"), false);
  assert.equal(isHumanAgent("Mozilla/5.0 (compatible; Googlebot/2.1)"), false);
  assert.equal(isHumanAgent("curl/8.4.0"), false);
  assert.equal(isHumanAgent(null), false);
});

test("московские сутки", () => {
  assert.equal(mskDay(new Date("2026-12-06T20:59:59Z")), "2026-12-06");
  assert.equal(mskDay(new Date("2026-12-06T21:00:00Z")), "2026-12-07");
});

test("воронка: доли от предыдущего шага, деление на ноль", () => {
  const f = buildFunnel({ search: 1000, bath_view: 400, checkout_view: 100, created: 30, confirmed: 27, completed: 0 });
  assert.deepEqual(f.map((s) => s.fromPrev), [null, 40, 25, 30, 90, 0]);
  assert.equal(buildFunnel({ search: 0, bath_view: 0, checkout_view: 0, created: 0, confirmed: 0, completed: 0 })[1]!.fromPrev, null);
});
