import { NextResponse } from "next/server";
import { z } from "zod";
import { isValidPoint } from "@gvidon/shared";
import { clientIp, hashIp } from "@/server/crypto";
import { noStore, parseJson } from "@/server/http";
import { placeCart, priceCart, type CreateError } from "@/server/orders";
import { spendable } from "@/server/certificates";
import { bonusBalance } from "@/server/referral";
import { currentSession } from "@/server/session";
import { audit } from "@/server/staff";
import { giveMarketingConsent } from "@/server/marketing";
import { cookies } from "next/headers";
import { env } from "@/server/env";
import { paymentProvider, sandboxProvider } from "@/server/pay/provider";

const Body = z
  .object({
    bathId: z.string().uuid(),
    deliveryAt: z.string().datetime({ offset: true }),
    pickupAt: z.string().datetime({ offset: true }),
    selfPickup: z.boolean(),
    address: z
      .object({ text: z.string().trim().min(2).max(300), lat: z.number(), lng: z.number() })
      .strict()
      .refine((a) => isValidPoint(a.lat, a.lng))
      .nullable(),
    extras: z.array(z.object({ id: z.string().uuid(), qty: z.number().int().min(1).max(20) }).strict()).max(30),
    also: z.array(z.string().uuid()).max(9).default([]),
    corp: z.boolean().optional(),
    brand: z.array(z.object({ code: z.string().regex(/^[a-z]{2,12}$/), qty: z.number().int().min(1).max(10) }).strict()).max(20).default([]),
    bather: z.object({ hours: z.number().int().min(1).max(12), adults: z.number().int().min(1).max(12), kids: z.number().int().min(0).max(10) }).strict().nullable().default(null),
    comment: z.string().trim().max(1000).default(""),
    method: z.enum(["card", "sbp", "certificate", "invoice"]),
    useBonus: z.boolean().default(false),
    certId: z.string().uuid().nullable().default(null),
    consent: z.literal(true),
    // Согласие на рекламу — необязательно и отдельно от оферты (38-ФЗ ст. 18)
    marketing: z.boolean().default(false),
  })
  .strict();

const STATUS: Partial<Record<CreateError, number>> = { payment_unavailable: 503, bath_not_found: 404, dates_taken: 409, brand_taken: 409, too_many_pending: 429, own_bath: 403 };

/**
 * Оплата корзины (прототип «4к. Оформление брони», шаг «Оплата»). Сумму считает сервер.
 * PAYMENT_PROVIDER=test — деньги не списываются; sandbox / yookassa — в ответе ссылка на страницу оплаты (деньги замораживаются).
 */
export async function POST(req: Request) {
  const session = await currentSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const d = parsed.data;
  const input = {
    bathId: d.bathId,
    deliveryAt: new Date(d.deliveryAt),
    pickupAt: new Date(d.pickupAt),
    selfPickup: d.selfPickup,
    address: d.address,
    extras: d.extras,
    brand: d.brand,
    comment: d.comment,
    also: d.corp ? d.also : d.also.slice(0, 5),
    corp: d.corp ?? false,
    bather: d.bather,
  };
  // Бонусы и сертификат: списываем сколько есть, но не больше суммы заказа — точную сумму проверит транзакция.
  let bonus = 0;
  let cert = 0;
  if (d.useBonus || d.method === "certificate") {
    const cart = await priceCart(input, session.userId);
    if ("error" in cart) return NextResponse.json({ error: cart.error }, { status: STATUS[cart.error] ?? 422, headers: noStore });
    const total = [cart.main, ...cart.also].reduce((s, p) => s + p.quote.orderTotal, 0);
    if (d.useBonus) bonus = Math.min(await bonusBalance(session.userId), total);
    if (d.method === "certificate") {
      const c = (await spendable(session.userId)).find((x) => x.id === d.certId);
      if (!c) return NextResponse.json({ error: "bad_payment" }, { status: 422, headers: noStore });
      cert = Math.min(c.balance, total - bonus);
    }
  }
  // Сквозные тесты проверяют путь ЮKassa через песочницу, не меняя настройку сервера
  const e2eSandbox = env().E2E === "1" && (await cookies()).get("gv-e2e-pay")?.value === "sandbox";
  const provider = e2eSandbox ? sandboxProvider() : paymentProvider();
  const r = await placeCart(session.userId, input, { method: d.method, bonus, cert, certId: d.certId }, { provider });
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: STATUS[r.error] ?? 422, headers: noStore });
  // Бонус за согласие — после оформления: тратится уже на следующий заказ
  if (d.marketing) await giveMarketingConsent(session.userId, hashIp(clientIp(req.headers)));
  await audit(session.userId, r.confirmationUrl ? "checkout.started" : "checkout.paid", hashIp(clientIp(req.headers)), { orders: r.ids.length, method: d.method, provider: provider.name }, { type: "order_group", id: r.groupId });
  return NextResponse.json({ ok: true, groupId: r.groupId, ids: r.ids, confirmationUrl: r.confirmationUrl }, { status: 201, headers: noStore });
}
