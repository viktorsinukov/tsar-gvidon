import "server-only";
import { randomUUID } from "node:crypto";
import { ykCreateBody, ykAmount, type CreatePaymentInput, type YkPayment } from "@gvidon/shared";
import { env } from "../env";

/**
 * Платёжный сервис. PAYMENT_PROVIDER:
 *  - test     — деньги не двигаются, оплата считается прошедшей сразу (автотесты, демо, пока нет договора);
 *  - sandbox  — как ЮKassa, но страница оплаты на нашем сайте (/pay/sandbox/…): проверяет весь путь
 *               «заморозка → решение владельца → списание или отмена» без договора и без сети;
 *  - yookassa — ЮKassa API v3 (тестовый магазин или боевой — решают ключи YOOKASSA_SHOP_ID / YOOKASSA_SECRET_KEY).
 */
export interface PaymentProvider {
  readonly name: "test" | "sandbox" | "yookassa";
  /** Оплата проходит не сразу: клиента отправляем на страницу оплаты, итог приходит уведомлением. */
  readonly async: boolean;
  create(i: CreatePaymentInput, idempotenceKey: string): Promise<YkPayment>;
  get(id: string): Promise<YkPayment>;
  capture(id: string, kop: number, idempotenceKey: string): Promise<YkPayment>;
  cancel(id: string, idempotenceKey: string): Promise<YkPayment>;
  refund(id: string, kop: number, idempotenceKey: string, description: string): Promise<{ id: string; status: string }>;
}

class YooKassa implements PaymentProvider {
  readonly name = "yookassa" as const;
  readonly async = true;
  constructor(
    private readonly shopId: string,
    private readonly secret: string,
    private readonly base: string,
  ) {}

  private async call<T>(method: "GET" | "POST", path: string, body?: unknown, idem?: string): Promise<T> {
    const res = await fetch(`${this.base}${path}`, {
      method,
      headers: {
        Authorization: `Basic ${Buffer.from(`${this.shopId}:${this.secret}`).toString("base64")}`,
        "Content-Type": "application/json",
        ...(idem ? { "Idempotence-Key": idem } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
    const text = await res.text();
    if (!res.ok) {
      // В ответе ЮKassa нет персональных данных — код и описание ошибки можно писать в журнал
      throw new Error(`yookassa ${method} ${path} → ${res.status}: ${text.slice(0, 300)}`);
    }
    return JSON.parse(text) as T;
  }

  create(i: CreatePaymentInput, idem: string) {
    return this.call<YkPayment>("POST", "/payments", ykCreateBody(i), idem);
  }
  get(id: string) {
    return this.call<YkPayment>("GET", `/payments/${encodeURIComponent(id)}`);
  }
  capture(id: string, kop: number, idem: string) {
    return this.call<YkPayment>("POST", `/payments/${encodeURIComponent(id)}/capture`, { amount: ykAmount(kop) }, idem);
  }
  cancel(id: string, idem: string) {
    return this.call<YkPayment>("POST", `/payments/${encodeURIComponent(id)}/cancel`, {}, idem);
  }
  refund(id: string, kop: number, idem: string, description: string) {
    return this.call<{ id: string; status: string }>("POST", "/refunds", { payment_id: id, amount: ykAmount(kop), description: description.slice(0, 250) }, idem);
  }
}

/**
 * Песочница: платёж живёт в базе (таблица payments, provider = "sandbox"), страница оплаты — наша.
 * Повторяет поведение ЮKassa: pending → waiting_for_capture → succeeded / canceled.
 */
class Sandbox implements PaymentProvider {
  readonly name = "sandbox" as const;
  readonly async = true;
  private async row(id: string) {
    const { prisma } = await import("@gvidon/db");
    return prisma.payment.findUnique({ where: { providerPaymentId: id } });
  }
  private view(id: string, status: YkPayment["status"], kop: number, origin: string): YkPayment {
    return { id, status, paid: status !== "pending" && status !== "canceled", amount: ykAmount(kop), confirmation: { type: "redirect", confirmation_url: `${origin}/pay/sandbox/${id}` } };
  }
  async create(i: CreatePaymentInput) {
    return this.view(`sbx-${randomUUID()}`, "pending", i.kop, new URL(i.returnUrl).origin);
  }
  async get(id: string) {
    const p = await this.row(id);
    if (!p) throw new Error("sandbox payment not found");
    const st: YkPayment["status"] = p.status === "pending" ? "pending" : p.status === "authorized" ? "waiting_for_capture" : p.status === "canceled" ? "canceled" : "succeeded";
    // Как у ЮKassa: после списания amount = фактически списанная сумма
    return this.view(id, st, st === "succeeded" ? p.captured : p.amount + p.deposit, "");
  }
  async capture(id: string, kop: number) {
    return { ...(await this.get(id)), status: "succeeded" as const, amount: ykAmount(kop) };
  }
  async cancel(id: string) {
    return { ...(await this.get(id)), status: "canceled" as const };
  }
  async refund(id: string) {
    return { id: `sbx-refund-${id}-${randomUUID().slice(0, 8)}`, status: "succeeded" };
  }
}

class TestProvider implements PaymentProvider {
  readonly name = "test" as const;
  readonly async = false;
  private ok(id: string, kop: number): YkPayment {
    return { id, status: "succeeded", paid: true, amount: ykAmount(kop) };
  }
  async create(i: CreatePaymentInput) {
    return this.ok(`test-${randomUUID()}`, i.kop);
  }
  async get(id: string) {
    return this.ok(id, 0);
  }
  async capture(id: string, kop: number) {
    return this.ok(id, kop);
  }
  async cancel(id: string) {
    return { ...this.ok(id, 0), status: "canceled" as const, paid: false };
  }
  async refund(id: string) {
    return { id: `test-refund-${id}`, status: "succeeded" };
  }
}

let cached: PaymentProvider | undefined;

export function paymentProvider(): PaymentProvider {
  if (cached) return cached;
  const e = env();
  cached =
    e.PAYMENT_PROVIDER === "yookassa"
      ? new YooKassa(e.YOOKASSA_SHOP_ID, e.YOOKASSA_SECRET_KEY, e.YOOKASSA_API_URL)
      : e.PAYMENT_PROVIDER === "sandbox"
        ? new Sandbox()
        : new TestProvider();
  return cached;
}

/** Песочница по требованию (сквозные тесты: путь ЮKassa при PAYMENT_PROVIDER=test). */
export function sandboxProvider(): PaymentProvider {
  return new Sandbox();
}

/** Провайдер по имени из записи платежа (платёж мог быть создан до смены настройки). */
export function providerFor(name: string): PaymentProvider {
  const p = paymentProvider();
  if (p.name === name) return p;
  if (name === "sandbox") return new Sandbox();
  if (name === "test") return new TestProvider();
  return p;
}
