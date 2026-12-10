import { test } from "node:test";
import assert from "node:assert/strict";
import { pickClientIp } from "../src/net/clientIp";

test("без доверенного прокси заголовок X-Forwarded-For игнорируется", () => {
  assert.equal(pickClientIp({ xff: "1.2.3.4", realIp: "9.9.9.9", trustedHops: 0 }), "9.9.9.9");
  assert.equal(pickClientIp({ xff: null, realIp: null, trustedHops: 0 }), "unknown");
});

test("один доверенный прокси: берём адрес, который дописал он (крайний справа), а не подставленный клиентом", () => {
  // клиент прислал «10.0.0.5», прокси дописал настоящий адрес 203.0.113.7
  assert.equal(pickClientIp({ xff: "10.0.0.5, 203.0.113.7", realIp: null, trustedHops: 1 }), "203.0.113.7");
  assert.equal(pickClientIp({ xff: "203.0.113.7", realIp: null, trustedHops: 1 }), "203.0.113.7");
});

test("два доверенных прокси подряд: второй справа", () => {
  assert.equal(pickClientIp({ xff: "6.6.6.6, 203.0.113.7, 10.1.1.1", realIp: null, trustedHops: 2 }), "203.0.113.7");
});

test("записей меньше, чем прокси, или мусор — не доверяем заголовку", () => {
  assert.equal(pickClientIp({ xff: "203.0.113.7", realIp: "198.51.100.2", trustedHops: 2 }), "198.51.100.2");
  assert.equal(pickClientIp({ xff: " , ", realIp: null, trustedHops: 1 }), "unknown");
  assert.equal(pickClientIp({ xff: "not-an-ip", realIp: null, trustedHops: 1 }), "unknown");
});

test("TRUST_PROXY: «1» и число — число прокси, пусто или 0 — не доверять", () => {
  assert.equal(pickClientIp({ xff: "10.0.0.5, 203.0.113.7", realIp: null, trustedHops: Number.parseInt("1", 10) }), "203.0.113.7");
});

test("IPv6 и адреса с ошибками", () => {
  assert.equal(pickClientIp({ xff: "evil, 2001:db8::1", realIp: null, trustedHops: 1 }), "2001:db8::1");
  assert.equal(pickClientIp({ xff: "999.1.1.1", realIp: null, trustedHops: 1 }), "unknown");
  assert.equal(pickClientIp({ xff: "1.2.3.4; drop", realIp: null, trustedHops: 1 }), "unknown");
});

test("trustedProxyHops: из TRUST_PROXY", async () => {
  const { trustedProxyHops } = await import("../src/net/clientIp");
  assert.equal(trustedProxyHops("1"), 1);
  assert.equal(trustedProxyHops("2"), 2);
  assert.equal(trustedProxyHops(""), 0);
  assert.equal(trustedProxyHops(undefined), 0);
  assert.equal(trustedProxyHops("yes"), 0);
});
