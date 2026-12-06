import { test } from "node:test";
import assert from "node:assert/strict";
import { RateLimiter, requestClass } from "../src/net/rateLimit";

test("лимит в окне, Retry-After до конца окна, новое окно сбрасывает счёт", () => {
  const rl = new RateLimiter(3, 60_000);
  const t0 = 1_000_000;
  assert.equal(rl.hit("ip", t0).ok, true);
  assert.equal(rl.hit("ip", t0 + 1).ok, true);
  assert.equal(rl.hit("ip", t0 + 2).remaining, 0);
  const over = rl.hit("ip", t0 + 10_000);
  assert.deepEqual(over, { ok: false, remaining: 0, retryAfterSeconds: 50 });
  assert.equal(rl.hit("other", t0 + 10_000).ok, true);
  assert.equal(rl.hit("ip", t0 + 60_000).ok, true);
});

test("память ограничена: при переполнении удаляются старые ключи", () => {
  const rl = new RateLimiter(1, 60_000, 100);
  for (let i = 0; i < 1000; i++) rl.hit(`k${i}`, 0);
  assert.ok(rl.size <= 100);
  for (let i = 0; i < 50; i++) rl.hit(`n${i}`, 70_000);
  assert.ok(rl.size <= 100);
});

test("классы запросов", () => {
  assert.equal(requestClass("POST", "/api/auth/request-code"), "auth");
  assert.equal(requestClass("POST", "/api/admin/2fa/verify"), "auth");
  assert.equal(requestClass("POST", "/api/orders"), "write");
  assert.equal(requestClass("GET", "/api/orders/x"), "read");
  assert.equal(requestClass("GET", "/api/health"), null);
  assert.equal(requestClass("GET", "/api/cron/sweep"), null);
  assert.equal(requestClass("GET", "/search"), null);
});
