import { test } from "node:test";
import assert from "node:assert/strict";
import { depositReturnKop, groupCaptureKop, groupResolved, isYooKassaIp, parseYkNotification, reconcileMismatch, ykAmount, ykCreateBody, ykKop, ykReceipt } from "../src/billing/yookassa";

test("суммы ЮKassa: копейки ↔ строка", () => {
  assert.deepEqual(ykAmount(123450), { value: "1234.50", currency: "RUB" });
  assert.deepEqual(ykAmount(5), { value: "0.05", currency: "RUB" });
  assert.equal(ykKop("1234.50"), 123450);
  assert.equal(ykKop("1234.5"), 123450);
  assert.equal(ykKop("10"), 1000);
  assert.throws(() => ykAmount(-1));
  assert.throws(() => ykAmount(1.5));
  assert.throws(() => ykKop("1,5"));
});

test("чек 54-ФЗ: сумма позиций равна платежу", () => {
  const r = ykReceipt("+79001234567", [{ title: "Аренда «Сказка»", kop: 1000000, qty: 1 }, { title: "Веники", kop: 50000, qty: 2 }], 1100001);
  assert.equal(r.customer.phone, "79001234567");
  const sum = r.items.reduce((s, i) => s + ykKop(i.amount.value) * Number(i.quantity), 0);
  assert.equal(sum, 1100001);
  assert.equal(r.items[0]!.vat_code, 1);
  assert.equal(r.items[0]!.payment_mode, "full_prepayment");
  const empty = ykReceipt("+79001234567", [], 5000);
  assert.equal(empty.items.length, 1);
  assert.equal(empty.items[0]!.amount.value, "50.00");
});

test("тело создания платежа", () => {
  const b = ykCreateBody({ kop: 2000000, description: "x".repeat(200), returnUrl: "https://gvidon.ru/checkout/done", capture: false, metadata: { group: "g1" } });
  assert.equal(b.capture, false);
  assert.equal(b.description.length, 128);
  assert.equal(b.confirmation.type, "redirect");
  assert.equal(b.amount.value, "20000.00");
  assert.ok(!("receipt" in b));
});

test("уведомления ЮKassa", () => {
  const id = "2d0b3e2a-000f-5000-9000-1b68e7b15f3f";
  assert.deepEqual(parseYkNotification({ type: "notification", event: "payment.waiting_for_capture", object: { id } }), { event: "payment.waiting_for_capture", paymentId: id });
  assert.deepEqual(parseYkNotification({ type: "notification", event: "refund.succeeded", object: { id: "r1-xxxxxxxxxxxxxxxxxxxxxx", payment_id: id } }), { event: "refund.succeeded", paymentId: id });
  assert.equal(parseYkNotification({ type: "notification", event: "payout.succeeded", object: { id } }), null);
  assert.equal(parseYkNotification({ event: "payment.succeeded", object: { id } }), null);
  assert.equal(parseYkNotification({ type: "notification", event: "payment.succeeded", object: { id: "'; drop" } }), null);
  assert.equal(parseYkNotification(null), null);
});

test("адреса ЮKassa", () => {
  assert.ok(isYooKassaIp("185.71.76.5"));
  assert.ok(isYooKassaIp("77.75.156.11"));
  assert.ok(isYooKassaIp("::ffff:77.75.153.100"));
  assert.ok(isYooKassaIp("2a02:5180:0:1::1"));
  assert.ok(!isYooKassaIp("185.71.76.40"));
  assert.ok(!isYooKassaIp("8.8.8.8"));
  assert.ok(!isYooKassaIp("not-an-ip"));
});

test("списание по группе заказов", () => {
  // баня 20 000 + залог 10 000, чан 5 000 + залог 3 000; бонусы 2 000 → заморожено 36 000
  const orders = [
    { status: "confirmed", orderTotal: 2000000, deposit: 1000000 },
    { status: "confirmed", orderTotal: 500000, deposit: 300000 },
  ];
  assert.equal(groupCaptureKop(3600000, orders, 200000, 0), 3600000);
  // владелец отказал по чану: бонусы вернулись первыми (2 000 из 5 000)
  const rej = [orders[0]!, { ...orders[1]!, status: "cancelled" }];
  assert.equal(groupCaptureKop(3600000, rej, 200000, 200000), 3000000);
  // все отказали — снимаем заморозку
  assert.equal(groupCaptureKop(3600000, rej.map((o) => ({ ...o, status: "breached" })), 200000, 200000), 0);
  // никогда не больше заморожено
  assert.equal(groupCaptureKop(1000, orders, 0, 0), 1000);
});

test("группа решена и возврат залога", () => {
  assert.ok(!groupResolved([{ status: "confirmed" }, { status: "awaiting_confirmation" }]));
  assert.ok(!groupResolved([{ status: "awaiting_payment" }]));
  assert.ok(groupResolved([{ status: "confirmed" }, { status: "cancelled" }]));
  assert.equal(depositReturnKop(1000000, 200000), 800000);
  assert.equal(depositReturnKop(1000000, 5000000), 0);
  assert.equal(depositReturnKop(1000000, -5), 1000000);
});

test("сверка с ЮKassa: совпадения и расхождения", () => {
  const amt = (v: string) => ({ value: v, currency: "RUB" });
  assert.equal(reconcileMismatch({ status: "pending", captured: 0 }, { status: "pending", amount: amt("100.00") }), null);
  assert.equal(reconcileMismatch({ status: "authorized", captured: 0 }, { status: "waiting_for_capture", amount: amt("100.00") }), null);
  assert.equal(reconcileMismatch({ status: "paid", captured: 9000 }, { status: "succeeded", amount: amt("90.00") }), null);
  assert.equal(reconcileMismatch({ status: "refunded", captured: 9000 }, { status: "succeeded", amount: amt("90") }), null);
  assert.equal(reconcileMismatch({ status: "canceled", captured: 0 }, { status: "canceled", amount: amt("100.00") }), null);
  assert.match(reconcileMismatch({ status: "pending", captured: 0 }, { status: "succeeded", amount: amt("100.00") }) ?? "", /статус/);
  assert.match(reconcileMismatch({ status: "paid", captured: 10000 }, { status: "canceled", amount: amt("100.00") }) ?? "", /статус/);
  assert.match(reconcileMismatch({ status: "paid", captured: 10000 }, { status: "succeeded", amount: amt("90.00") }) ?? "", /списано/);
});
