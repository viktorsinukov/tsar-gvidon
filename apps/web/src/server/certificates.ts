import "server-only";
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { prisma, Prisma } from "@gvidon/db";
import { DEFAULT_SETTINGS, maskPhone, normalizeRuPhone } from "@gvidon/shared";
import { decryptFieldText, encryptField, generateCertificateCode, normalizeCertificateCode } from "@gvidon/shared/server";
import { randomToken } from "./crypto";
import { emailSender } from "./email";
import { env } from "./env";
import { keyring } from "./keyring";
import { refundToCard, startSimplePayment } from "./pay/flow";
import { paymentProvider, type PaymentProvider } from "./pay/provider";
import { smsSender } from "./sms";

/**
 * Подарочные сертификаты (прототипы «1с. Подарить сертификат» и «7.5 Клиент: сертификаты»).
 * Сертификат закреплён за номером получателя: телефон зашифрован, поиск — по HMAC.
 * Как только получатель входит по этому номеру — сертификат в его кабинете (активирован).
 */
export const CERT_MIN = 50_000; // 500 ₽
export const CERT_MAX = 20_000_000; // 200 000 ₽

export function phoneKey(phone: string): string {
  return createHmac("sha256", env().SESSION_SECRET).update(`cert:${phone}`).digest("hex");
}

function phoneOf(c: { id: string; recipientPhoneEnc: Uint8Array }): string {
  return decryptFieldText(keyring(), c.recipientPhoneEnc, `cert_phone:${c.id}`);
}

function rubText(k: number): string {
  return `${Math.round(k / 100).toLocaleString("ru-RU").replace(/\u00a0/g, " ")} ₽`;
}

export interface BuyInput {
  amount: number; // копейки
  recipientName: string;
  recipientPhone: string;
  fromName: string;
  message: string;
  emailTo: "recipient" | "buyer";
  email: string | null;
  sendAt: Date | null; // null — сразу после оплаты
  method: "card" | "sbp";
}

/**
 * Покупка: оплата, выпуск сертификата и (если «сразу») SMS получателю.
 * Режим test — оплата проходит сразу. ЮKassa / песочница — сертификат «ждёт оплаты» и нигде не виден,
 * в ответе ссылка на страницу оплаты; после оплаты — certificatePaid().
 */
export async function buyCertificate(
  buyerId: string,
  input: BuyInput,
  provider: PaymentProvider = paymentProvider(),
): Promise<{ id: string; code: string; confirmationUrl: string | null } | { error: "invalid_phone" | "bad_amount" | "own_phone" | "bad_date" | "payment_unavailable" }> {
  const phone = normalizeRuPhone(input.recipientPhone);
  if (!phone) return { error: "invalid_phone" };
  if (input.amount < CERT_MIN || input.amount > CERT_MAX || input.amount % 100 !== 0) return { error: "bad_amount" };
  const now = new Date();
  if (input.sendAt && (input.sendAt.getTime() < now.getTime() - 60_000 || input.sendAt.getTime() > now.getTime() + 366 * 86_400_000)) return { error: "bad_date" };
  const buyer = await prisma.user.findUnique({ where: { id: buyerId }, select: { phone: true } });
  if (!buyer) return { error: "invalid_phone" };

  const sendAt = input.sendAt ?? now;
  const expiresAt = new Date(sendAt);
  expiresAt.setUTCMonth(expiresAt.getUTCMonth() + DEFAULT_SETTINGS.certificate.validityMonths);
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateCertificateCode();
    try {
      const cert = await prisma.$transaction(async (tx) => {
        const pay = await tx.payment.create({ data: { clientId: buyerId, purpose: "certificate", method: input.method, amount: input.amount, provider: provider.name, status: provider.async ? "pending" : "paid" } });
        const c = await tx.giftCertificate.create({
          data: {
            status: provider.async ? "awaiting_payment" : "scheduled",
            code,
            cardToken: randomToken(18),
            amount: input.amount,
            balance: input.amount,
            buyerId,
            fromName: input.fromName,
            recipientName: input.recipientName,
            recipientPhoneHash: phoneKey(phone),
            recipientPhoneEnc: new Uint8Array(Buffer.alloc(0)),
            recipientLast4: phone.slice(-4),
            emailTo: input.emailTo,
            message: input.message || null,
            sendAt,
            expiresAt,
            paymentId: pay.id,
            txs: { create: { amount: input.amount, kind: "issue", note: `оплата ${input.method}` } },
          },
        });
        const enc = new Uint8Array(encryptField(keyring(), phone, `cert_phone:${c.id}`));
        const email = input.email ? new Uint8Array(encryptField(keyring(), input.email, `cert_email:${c.id}`)) : null;
        return tx.giftCertificate.update({ where: { id: c.id }, data: { recipientPhoneEnc: enc, emailEnc: email } });
      });
      if (provider.async && cert.paymentId) {
        try {
          const url = await startSimplePayment(cert.paymentId, { description: `Подарочный сертификат «Царь Гвидон» ${rubText(input.amount)}`, returnPath: "/account/certificates", items: [{ title: `Подарочный сертификат на ${rubText(input.amount)}`, kop: input.amount, qty: 1 }] }, provider);
          return { id: cert.id, code: cert.code, confirmationUrl: url };
        } catch (e) {
          console.error("certificate payment start", e);
          await prisma.payment.update({ where: { id: cert.paymentId }, data: { status: "canceled" } });
          await certificateUnpaid(cert.paymentId);
          return { error: "payment_unavailable" as const };
        }
      }
      if (!input.sendAt) await deliver(cert.id);
      return { id: cert.id, code: cert.code, confirmationUrl: null };
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") continue;
      throw e;
    }
  }
  throw new Error("could not allocate certificate code");
}

/** Оплата сертификата прошла: он выпускается (и уходит получателю, если «сразу»). Повтор безопасен. */
export async function certificatePaid(paymentId: string) {
  const c = await prisma.giftCertificate.findFirst({ where: { paymentId, status: "awaiting_payment" }, select: { id: true, sendAt: true } });
  if (!c) return;
  const moved = await prisma.giftCertificate.updateMany({ where: { id: c.id, status: "awaiting_payment" }, data: { status: "scheduled" } });
  if (moved.count && c.sendAt.getTime() <= Date.now() + 60_000) await deliver(c.id);
}

/** Оплата не прошла или время вышло: неоплаченный сертификат удаляется — его никто не видел. */
export async function certificateUnpaid(paymentId: string) {
  const c = await prisma.giftCertificate.findFirst({ where: { paymentId, status: "awaiting_payment" }, select: { id: true } });
  if (!c) return;
  await prisma.$transaction([prisma.certificateTx.deleteMany({ where: { certificateId: c.id } }), prisma.giftCertificate.deleteMany({ where: { id: c.id, status: "awaiting_payment" } })]);
}

/** SMS получателю и письмо с открыткой. Повторно не отправляет. Если получатель уже с нами — сразу в кабинет. */
export async function deliver(certId: string): Promise<void> {
  const c = await prisma.giftCertificate.findUnique({ where: { id: certId } });
  if (!c || c.status !== "scheduled") return;
  const moved = await prisma.giftCertificate.updateMany({ where: { id: c.id, status: "scheduled" }, data: { status: "sent", sentAt: new Date() } });
  if (moved.count === 0) return;
  const phone = phoneOf(c);
  const origin = env().APP_ORIGIN ?? "";
  await smsSender()
    .send(phone, `${c.recipientName}, ${c.fromName} дарит вам ${rubText(c.amount)} на баню «Царь Гвидон»! Подарок уже ждёт вас: войдите по этому номеру — ${origin.replace(/^https?:\/\//, "")}/account/certificates. Код ${c.code}`)
    .catch(() => undefined);
  if (c.emailEnc) {
    const email = decryptFieldText(keyring(), c.emailEnc, `cert_email:${c.id}`);
    await emailSender()
      .send(email, `Баня в подарок — ${rubText(c.amount)}`, `${c.recipientName}, ${c.fromName} дарит вам сертификат «Царь Гвидон» на ${rubText(c.amount)}.\nКод: ${c.code}\nОткрытка для печати: ${origin}/podarok/${c.cardToken}\nВойдите по номеру, на который он оформлен, — сертификат уже в кабинете.`)
      .catch(() => undefined);
  }
  const user = await prisma.user.findUnique({ where: { phone }, select: { id: true } });
  if (user) await bindForUser(user.id, phone);
}

/** Плановые SMS «в день праздника» и истечение срока. Вызывается из /api/cron/sweep. */
export async function sweepCertificates(): Promise<number> {
  const due = await prisma.giftCertificate.findMany({ where: { status: "scheduled", sendAt: { lte: new Date() } }, select: { id: true }, take: 100 });
  for (const c of due) await deliver(c.id);
  await prisma.giftCertificate.updateMany({ where: { status: { in: ["sent", "active"] }, expiresAt: { lt: new Date() } }, data: { status: "expired" } });
  return due.length;
}

/** Вход получателя по номеру: все отправленные на этот номер сертификаты — в его кабинет. */
export async function bindForUser(userId: string, phone: string): Promise<number> {
  const r = await prisma.giftCertificate.updateMany({
    where: { recipientPhoneHash: phoneKey(phone), recipientUserId: null, status: "sent" },
    data: { recipientUserId: userId, status: "active", activatedAt: new Date() },
  });
  return r.count;
}

export async function myCertificates(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { phone: true } });
  if (user) await bindForUser(userId, user.phone);
  const [mine, gifted] = await Promise.all([
    prisma.giftCertificate.findMany({ where: { recipientUserId: userId }, orderBy: { createdAt: "desc" }, include: { txs: { orderBy: { createdAt: "asc" } } } }),
    prisma.giftCertificate.findMany({ where: { buyerId: userId, status: { not: "awaiting_payment" } }, orderBy: { createdAt: "desc" } }),
  ]);
  return {
    mine,
    gifted: gifted.map((g) => {
      let phone = "";
      try {
        phone = maskPhone(phoneOf(g));
      } catch {
        phone = `•••${g.recipientLast4}`;
      }
      return { ...g, recipientPhoneMasked: phone };
    }),
  };
}

/** Действующие сертификаты для оплаты брони. */
export async function spendable(userId: string) {
  const now = new Date();
  return prisma.giftCertificate.findMany({ where: { recipientUserId: userId, status: "active", balance: { gt: 0 }, expiresAt: { gt: now } }, orderBy: { expiresAt: "asc" }, select: { id: true, code: true, balance: true, expiresAt: true } });
}

/** Списание при оплате корзины — внутри транзакции оформления. */
export async function spendCertificate(tx: Prisma.TransactionClient, clientId: string, certId: string | null, amount: number, groupId: string): Promise<void> {
  if (!certId) throw new Error("cert_missing");
  const r = await tx.giftCertificate.updateMany({
    where: { id: certId, recipientUserId: clientId, status: "active", expiresAt: { gt: new Date() }, balance: { gte: amount } },
    data: { balance: { decrement: amount } },
  });
  if (r.count !== 1) throw new Error("cert_unavailable");
  await tx.certificateTx.create({ data: { certificateId: certId, amount: -amount, kind: "spend", groupId } });
}

/** Возврат на сертификат при отмене заказа, оплаченного сертификатом. */
export async function refundToCertificate(tx: Prisma.TransactionClient, groupId: string, amount: number): Promise<number> {
  if (amount <= 0) return 0;
  const spent = await tx.certificateTx.findFirst({ where: { groupId, kind: "spend" }, select: { certificateId: true, amount: true } });
  if (!spent) return 0;
  const back = Math.min(amount, -spent.amount);
  await tx.giftCertificate.update({ where: { id: spent.certificateId }, data: { balance: { increment: back } } });
  await tx.certificateTx.create({ data: { certificateId: spent.certificateId, amount: back, kind: "refund", groupId } });
  return back;
}

/** Покупатель: поменять номер получателя, пока подарок не активирован. */
export async function changeRecipientPhone(buyerId: string, certId: string, rawPhone: string): Promise<true | "not_found" | "invalid_phone" | "already_active"> {
  const phone = normalizeRuPhone(rawPhone);
  if (!phone) return "invalid_phone";
  const c = await prisma.giftCertificate.findFirst({ where: { id: certId, buyerId } });
  if (!c) return "not_found";
  if (c.status !== "scheduled" && c.status !== "sent") return "already_active";
  await prisma.giftCertificate.update({
    where: { id: c.id },
    data: { recipientPhoneHash: phoneKey(phone), recipientPhoneEnc: new Uint8Array(encryptField(keyring(), phone, `cert_phone:${c.id}`)), recipientLast4: phone.slice(-4) },
  });
  if (c.status === "sent") {
    await smsSender()
      .send(phone, `${c.recipientName}, ${c.fromName} дарит вам ${rubText(c.amount)} на баню «Царь Гвидон»! Войдите по этому номеру — подарок уже в кабинете. Код ${c.code}`)
      .catch(() => undefined);
    const user = await prisma.user.findUnique({ where: { phone }, select: { id: true } });
    if (user) await bindForUser(user.id, phone);
  }
  return true;
}

/** Покупатель: вернуть деньги, пока подарок не активирован (тестовый режим — без реального списания). */
export async function refundCertificate(buyerId: string, certId: string): Promise<true | "not_found" | "already_active"> {
  const r = await prisma.$transaction(async (tx) => {
    const c = await tx.giftCertificate.findFirst({ where: { id: certId, buyerId } });
    if (!c) return "not_found" as const;
    const moved = await tx.giftCertificate.updateMany({ where: { id: c.id, status: { in: ["scheduled", "sent"] } }, data: { status: "refunded", balance: 0 } });
    if (moved.count === 0) return "already_active" as const;
    await tx.certificateTx.create({ data: { certificateId: c.id, amount: -c.balance, kind: "refund", note: "возврат покупателю" } });
    return { paymentId: c.paymentId, amount: c.amount, code: c.code };
  });
  if (typeof r === "string") return r;
  // ЮKassa: возврат на карту (до смены статуса — refundToCard проверяет, что платёж списан); test — только запись
  if (r.paymentId) {
    await refundToCard(r.paymentId, r.amount, `cert-refund:${r.paymentId}`, `Возврат сертификата ${r.code}`).catch((e: unknown) => console.error("certificate refund", e));
    await prisma.payment.update({ where: { id: r.paymentId }, data: { status: "refunded", refunded: r.amount } });
  }
  return true;
}

const CLAIM_TTL_MS = 10 * 60_000;
const claimHash = (code: string) => createHmac("sha256", env().OTP_PEPPER).update(`cert-claim:${code}`).digest("hex");

/** «Есть код с открытки?»: SMS-код на привязанный номер; ввод кода — сертификат переходит к вам. */
export async function startClaim(userId: string, rawCode: string): Promise<{ masked: string } | "not_found" | "already_yours" | "already_active" | "too_many"> {
  const code = normalizeCertificateCode(rawCode);
  const c = await prisma.giftCertificate.findUnique({ where: { code } });
  if (!c || c.status === "refunded" || c.status === "expired" || c.status === "scheduled" || c.status === "awaiting_payment") return "not_found";
  if (c.recipientUserId === userId) return "already_yours";
  if (c.recipientUserId) return "already_active";
  const recent = await prisma.certificateClaim.count({ where: { certificateId: c.id, createdAt: { gt: new Date(Date.now() - 3_600_000) } } });
  if (recent >= 3) return "too_many";
  const otp = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await prisma.certificateClaim.create({ data: { certificateId: c.id, userId, codeHash: claimHash(otp), expiresAt: new Date(Date.now() + CLAIM_TTL_MS) } });
  const phone = phoneOf(c);
  await smsSender().send(phone, `Код ${otp} — подтверждение сертификата ${c.code} «Царь Гвидон» для другого номера. Никому не сообщайте, если не вы просили.`);
  return { masked: maskPhone(phone) };
}

export async function finishClaim(userId: string, rawCode: string, otp: string): Promise<true | "invalid_code" | "not_found"> {
  const code = normalizeCertificateCode(rawCode);
  const c = await prisma.giftCertificate.findUnique({ where: { code }, select: { id: true, recipientUserId: true, status: true } });
  if (!c || c.recipientUserId || c.status !== "sent") return "not_found";
  const claim = await prisma.certificateClaim.findFirst({ where: { certificateId: c.id, userId, expiresAt: { gt: new Date() } }, orderBy: { createdAt: "desc" } });
  if (!claim || claim.attempts >= 5) return "invalid_code";
  await prisma.certificateClaim.update({ where: { id: claim.id }, data: { attempts: { increment: 1 } } });
  const a = Buffer.from(claim.codeHash, "hex");
  const b = Buffer.from(claimHash(otp.replace(/\D/g, "")), "hex");
  if (a.length !== b.length || !timingSafeEqual(a, b)) return "invalid_code";
  const r = await prisma.giftCertificate.updateMany({ where: { id: c.id, recipientUserId: null, status: "sent" }, data: { recipientUserId: userId, status: "active", activatedAt: new Date() } });
  return r.count === 1 ? true : "not_found";
}
