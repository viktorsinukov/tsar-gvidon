import { test } from "node:test";
import assert from "node:assert/strict";
import { missesNewOrders, notifyEnabled, sanitizeNotifyOff } from "../src/notify/prefs";

test("настройки уведомлений: только известные сочетания, по умолчанию всё включено", () => {
  assert.deepEqual(sanitizeNotifyOff(["new_order:sms", "new_order:sms", "chat:sms", "hack:push", "order_status:push"]), ["new_order:sms", "order_status:push"]);
  assert.equal(notifyEnabled([], "new_order", "sms"), true);
  assert.equal(notifyEnabled(["new_order:sms"], "new_order", "sms"), false);
  assert.equal(notifyEnabled(["new_order:sms"], "new_order", "push"), true);
});

test("предупреждение, если новые заявки выключены везде", () => {
  assert.equal(missesNewOrders(["new_order:sms", "new_order:push"]), false);
  assert.equal(missesNewOrders(["new_order:sms", "new_order:push", "new_order:telegram"]), true);
});
