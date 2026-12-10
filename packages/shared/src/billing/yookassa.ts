/**
 * ЮKassa (API v3): чистые правила без сети — суммы, тела запросов, чек 54-ФЗ, разбор уведомлений,
 * сколько списать с замороженной суммы по группе заказов. Сетевые вызовы — на сервере (apps/web/src/server/pay).
 *
 * Схема оплаты брони: при оформлении деньги (аренда + залог) замораживаются на карте (capture: false).
 * Владелец подтвердил — списываем; отказал или не ответил — снимаем заморозку, деньги не двигались.
 * Залог возвращается возвратом после сдачи бани (за вычетом удержания за уборку).
 */

export type YkStatus = "pending" | "waiting_for_capture" | "succeeded" | "canceled";

export interface YkPayment {
  id: string;
  status: YkStatus;
  paid: boolean;
  amount: { value: string; currency: string };
  confirmation?: { type: string; confirmation_url?: string };
  metadata?: Record<string, string>;
  cancellation_details?: { party: string; reason: string };
}

/** Копейки → строка ЮKassa «1234.50». */
export function ykAmount(kop: number): { value: string; currency: "RUB" } {
  if (!Number.isInteger(kop) || kop < 0) throw new RangeError("amount must be non-negative integer kopecks");
  return { value: `${Math.floor(kop / 100)}.${String(kop % 100).padStart(2, "0")}`, currency: "RUB" };
}

/** Строка ЮKassa «1234.5» → копейки. */
export function ykKop(value: string): number {
  if (!/^\d+(\.\d{1,2})?$/.test(value)) throw new RangeError(`bad amount ${value}`);
  const [r, k = "0"] = value.split(".");
  return Number(r) * 100 + Number(k.padEnd(2, "0"));
}

export interface ReceiptItem {
  title: string;
  kop: number; // цена за единицу
  qty: number;
}

/**
 * Чек 54-ФЗ: позиции — услуги, полная предоплата, без НДС (платформа на УСН; vat_code 1).
 * Название позиции ЮKassa ограничивает 128 символами. Сумма позиций должна совпасть с суммой платежа —
 * расхождение из-за округлений добавляется к последней позиции.
 */
export function ykReceipt(phone: string, items: ReceiptItem[], totalKop: number) {
  const list = items.filter((i) => i.kop > 0 && i.qty > 0).map((i) => ({ ...i }));
  if (list.length === 0) list.push({ title: "Аренда мобильной бани", kop: totalKop, qty: 1 });
  const sum = list.reduce((s, i) => s + i.kop * i.qty, 0);
  const last = list[list.length - 1]!;
  if (sum !== totalKop) {
    const diff = totalKop - sum;
    if (last.qty === 1 && last.kop + diff > 0) last.kop += diff;
    else list.push({ title: "Корректировка", kop: diff, qty: 1 });
  }
  return {
    customer: { phone: phone.replace(/^\+/, "") },
    items: list.map((i) => ({
      description: i.title.slice(0, 128),
      quantity: String(i.qty),
      amount: ykAmount(i.kop),
      vat_code: 1,
      payment_subject: "service",
      payment_mode: "full_prepayment",
    })),
  };
}

export interface CreatePaymentInput {
  kop: number;
  description: string;
  returnUrl: string;
  capture: boolean;
  metadata: Record<string, string>;
  receipt?: ReturnType<typeof ykReceipt>;
}

export function ykCreateBody(i: CreatePaymentInput) {
  return {
    amount: ykAmount(i.kop),
    capture: i.capture,
    confirmation: { type: "redirect", return_url: i.returnUrl },
    description: i.description.slice(0, 128),
    metadata: i.metadata,
    ...(i.receipt ? { receipt: i.receipt } : {}),
  };
}

const EVENTS = ["payment.waiting_for_capture", "payment.succeeded", "payment.canceled", "refund.succeeded"] as const;
export type YkEvent = (typeof EVENTS)[number];

/**
 * Уведомление ЮKassa. Подписи у уведомлений нет — поэтому из него берём только id платежа,
 * а настоящий статус сервер запрашивает у ЮKassa сам.
 */
export function parseYkNotification(body: unknown): { event: YkEvent; paymentId: string } | null {
  if (!body || typeof body !== "object") return null;
  const b = body as { type?: unknown; event?: unknown; object?: { id?: unknown; payment_id?: unknown } };
  if (b.type !== "notification" || typeof b.event !== "string" || !(EVENTS as readonly string[]).includes(b.event)) return null;
  const id = b.event === "refund.succeeded" ? b.object?.payment_id : b.object?.id;
  if (typeof id !== "string" || !/^[0-9a-f-]{20,64}$/i.test(id)) return null;
  return { event: b.event as YkEvent, paymentId: id };
}

/** Сети, с которых ЮKassa шлёт уведомления (документация ЮKassa, раздел «Входящие уведомления»). */
const YK_NETS = ["185.71.76.0/27", "185.71.77.0/27", "77.75.153.0/25", "77.75.156.11/32", "77.75.156.35/32", "77.75.154.128/25"];

function ip4(ip: string): number | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip.replace(/^::ffff:/, ""));
  if (!m) return null;
  const p = m.slice(1).map(Number);
  if (p.some((x) => x > 255)) return null;
  return ((p[0]! << 24) >>> 0) + (p[1]! << 16) + (p[2]! << 8) + p[3]!;
}

export function isYooKassaIp(ip: string): boolean {
  if (/^2a02:5180:/i.test(ip)) return true;
  const n = ip4(ip);
  if (n === null) return false;
  return YK_NETS.some((net) => {
    const [base, bits] = net.split("/");
    const b = ip4(base!)!;
    const mask = Number(bits) === 0 ? 0 : (0xffffffff << (32 - Number(bits))) >>> 0;
    return (n & mask) >>> 0 === (b & mask) >>> 0;
  });
}

export interface GroupOrder {
  status: string;
  orderTotal: number;
  deposit: number;
}

/**
 * Сколько списать с замороженной суммы, когда все заявки группы решены.
 * Нужна оплата картой = (сумма + залог по подтверждённым) − (бонусы и сертификат, которые остались в оплате).
 * Не больше заморожено. 0 — заморозку снимаем целиком.
 */
export function groupCaptureKop(hold: number, orders: GroupOrder[], bonusCertUsed: number, bonusCertReturned: number): number {
  const live = orders.filter((o) => o.status !== "cancelled" && o.status !== "breached");
  const need = live.reduce((s, o) => s + o.orderTotal + o.deposit, 0) - Math.max(0, bonusCertUsed - bonusCertReturned);
  return Math.max(0, Math.min(hold, need));
}

/** Все заявки группы решены — ни одна не ждёт оплаты или ответа владельца. */
export function groupResolved(orders: { status: string }[]): boolean {
  return orders.every((o) => o.status !== "awaiting_payment" && o.status !== "awaiting_confirmation");
}

/** Возврат залога после сдачи: удержание за уборку не больше самого залога. */
export function depositReturnKop(deposit: number, retained: number): number {
  return Math.max(0, deposit - Math.min(Math.max(0, retained), deposit));
}

/** Наши статусы платежа, которые соответствуют статусу ЮKassa. */
const RECONCILE_MAP: Record<YkStatus, readonly string[]> = {
  pending: ["pending"],
  waiting_for_capture: ["authorized"],
  succeeded: ["paid", "partially_refunded", "refunded"],
  canceled: ["canceled"],
};

/**
 * Ежедневная сверка с ЮKassa: совпадает ли наша запись с состоянием платежа у провайдера.
 * Возвращает null, если всё сходится, иначе — короткое описание расхождения (без персональных данных).
 * Для списанного платежа сверяется и сумма: amount у ЮKassa после списания = фактически списанное.
 */
export function reconcileMismatch(our: { status: string; captured: number }, yk: Pick<YkPayment, "status" | "amount">): string | null {
  const allowed = RECONCILE_MAP[yk.status];
  if (!allowed) return `неизвестный статус ЮKassa ${String(yk.status)}`;
  if (!allowed.includes(our.status)) return `статус: у нас ${our.status}, в ЮKassa ${yk.status}`;
  if (yk.status === "succeeded") {
    const kop = ykKop(yk.amount.value);
    if (kop !== our.captured) return `списано: у нас ${our.captured} коп., в ЮKassa ${kop} коп.`;
  }
  return null;
}
