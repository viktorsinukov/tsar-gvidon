import { test } from "node:test";
import assert from "node:assert/strict";
import { ALL_PERMISSIONS, SYSTEM_ROLES, can, effectivePermissions, grantableBy, isPermission, maskEmail, maskName } from "../src/access/permissions.ts";

test("администратор получает все права", () => {
  const p = effectivePermissions(["admin"]);
  assert.equal(p.size, ALL_PERMISSIONS.length);
});

test("закупщик не видит выплаты и журнал", () => {
  const p = effectivePermissions(["procurement"]);
  assert.ok(can(p, "brand.edit"));
  assert.ok(!can(p, "payouts.view"));
  assert.ok(!can(p, "audit.view"));
});

test("аналитик видит цифры, но не персональные данные и не выгружает контакты", () => {
  const p = effectivePermissions(["analyst"]);
  assert.ok(can(p, "funnel.export"));
  assert.ok(!can(p, "users.pii"));
  assert.ok(!can(p, "users.export"));
  assert.ok(!can(p, "orders.pii"));
});

test("свои роли объединяются с системными, мусор отбрасывается, view добавляется сам", () => {
  const p = effectivePermissions(["moderator"], [["payouts.export", "hack.everything"]]);
  assert.ok(can(p, "payouts.export"));
  assert.ok(can(p, "payouts.view"));
  assert.ok(!p.has("hack.everything" as never));
});

test("все права системных ролей существуют в каталоге", () => {
  for (const r of Object.values(SYSTEM_ROLES)) for (const x of r.permissions) assert.ok(isPermission(x), x);
});

test("нельзя выдать то, чего нет у себя", () => {
  const sup = effectivePermissions(["support"]);
  assert.deepEqual(grantableBy(sup, ["orders.view"]), { ok: true });
  assert.equal(grantableBy(sup, ["payouts.export"]).ok, false);
});

test("маскирование", () => {
  assert.equal(maskName("Иван Петров"), "Иван П.");
  assert.equal(maskEmail("ivan@mail.ru"), "i***@mail.ru");
});
