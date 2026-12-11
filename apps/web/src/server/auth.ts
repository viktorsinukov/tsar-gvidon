import "server-only";
import { prisma, Prisma } from "@gvidon/db";
import { DEFAULT_SETTINGS, normalizeRuPhone, missingSignupConsents } from "@gvidon/shared";
import { checkChallenge, decideSend, generateOtp, generateReferralCode, hashOtp, verifyOtpHash } from "@gvidon/shared/server";
import { env } from "./env";
import { linkLeadOnRegister } from "./leads";
import { attachAd } from "./ads";
import { attachReferral } from "./referral";
import { smsSender } from "./sms";

export const CONSENT_VERSION = "2026-12-05";

export type RequestCodeResult =
  | { ok: true; retryAfterSeconds: number }
  | { ok: false; error: "invalid_phone" | "rate_limited"; retryAfterSeconds?: number };

/**
 * Запрос кода. Ответ не раскрывает, зарегистрирован ли номер.
 */
export async function requestCode(rawPhone: string, ipHash: string, purpose: "login" | "delete" = "login"): Promise<RequestCodeResult> {
  const phone = normalizeRuPhone(rawPhone);
  if (!phone) return { ok: false, error: "invalid_phone" };

  const now = new Date();
  const hourAgo = new Date(now.getTime() - 3_600_000);
  const [phoneSends, ipSends] = await Promise.all([
    prisma.otpChallenge.findMany({ where: { phone, createdAt: { gt: hourAgo } }, select: { createdAt: true } }),
    prisma.otpChallenge.findMany({ where: { ipHash, createdAt: { gt: hourAgo } }, select: { createdAt: true } }),
  ]);
  const decision = decideSend(
    now,
    phoneSends.map((c) => c.createdAt),
    ipSends.map((c) => c.createdAt),
  );
  if (!decision.ok) return { ok: false, error: "rate_limited", retryAfterSeconds: decision.retryAfterSeconds };

  const code = generateOtp();
  await prisma.otpChallenge.create({ data: { phone, ipHash, codeHash: hashOtp(env().OTP_PEPPER, phone, code) } });
  const text = purpose === "delete" ? `Код для удаления аккаунта «Царь Гвидон»: ${code}. Если это не вы — не вводите его и смените доступ к телефону.` : `Код для входа в «Царь Гвидон»: ${code}. Никому его не сообщайте.`;
  await smsSender().send(phone, text);
  return { ok: true, retryAfterSeconds: DEFAULT_SETTINGS.auth.otpResendCooldownSeconds };
}

export type VerifyResult =
  | { ok: true; userId: string; isNew: boolean }
  | { ok: false; error: "invalid_phone" | "invalid_code" | "expired" | "too_many_attempts" | "consent_required" | "terms_required" };

type CodeError = "invalid_code" | "expired" | "too_many_attempts";

/** Проверка последнего кода для номера: срок, попытки (атомарно), хэш. Код не гасится. */
async function checkCode(phone: string, code: string): Promise<{ ok: true; challengeId: string } | { ok: false; error: CodeError }> {
  const challenge = await prisma.otpChallenge.findFirst({
    where: { phone, consumedAt: null },
    orderBy: { createdAt: "desc" },
  });
  if (!challenge) return { ok: false, error: "expired" };

  const state = checkChallenge(
    { createdAt: challenge.createdAt, attempts: challenge.attempts, consumed: challenge.consumedAt !== null },
    new Date(),
  );
  if (!state.ok) return { ok: false, error: state.reason === "too_many_attempts" ? "too_many_attempts" : "expired" };

  // Попытку засчитываем до сравнения и атомарно — параллельные запросы не обойдут лимит.
  const bumped = await prisma.otpChallenge.updateMany({
    where: { id: challenge.id, consumedAt: null, attempts: { lt: DEFAULT_SETTINGS.auth.otpMaxAttempts } },
    data: { attempts: { increment: 1 } },
  });
  if (bumped.count === 0) return { ok: false, error: "too_many_attempts" };

  if (!verifyOtpHash(env().OTP_PEPPER, phone, code, challenge.codeHash)) return { ok: false, error: "invalid_code" };
  return { ok: true, challengeId: challenge.id };
}

async function consume(challengeId: string): Promise<boolean> {
  const r = await prisma.otpChallenge.updateMany({ where: { id: challengeId, consumedAt: null }, data: { consumedAt: new Date() } });
  return r.count === 1;
}

/** Подтверждение опасного действия (удаление аккаунта) кодом на свой номер. */
export async function confirmOwnCode(phone: string, code: string): Promise<true | CodeError> {
  const c = await checkCode(phone, code);
  if (!c.ok) return c.error;
  return (await consume(c.challengeId)) ? true : "expired";
}

export async function verifyCode(rawPhone: string, code: string, consents: { terms: boolean; personalData: boolean }, ipHash: string): Promise<VerifyResult> {
  const phone = normalizeRuPhone(rawPhone);
  if (!phone) return { ok: false, error: "invalid_phone" };
  const c = await checkCode(phone, code);
  if (!c.ok) return { ok: false, error: c.error };

  const existing = await prisma.user.findUnique({ where: { phone }, select: { id: true, status: true } });
  // Новому пользователю нужны условия и отдельное согласие на ПДн (156-ФЗ); код не сгорает, чтобы можно было поставить галочки и повторить.
  const missing = missingSignupConsents({ isNew: !existing, terms: consents.terms, personalData: consents.personalData });
  if (missing.length) return { ok: false, error: missing.includes("personal_data") ? "consent_required" : "terms_required" };

  if (!(await consume(c.challengeId))) return { ok: false, error: "expired" };

  if (existing) {
    if (existing.status !== "active") return { ok: false, error: "invalid_code" };
    await audit(existing.id, "auth.login", ipHash);
    await import("./certificates").then((m) => m.bindForUser(existing.id, phone)).catch(() => undefined);
    return { ok: true, userId: existing.id, isNew: false };
  }

  const user = await createUser(phone, ipHash);
  await attachReferral(user.id);
  // Реклама — после приглашения: приглашённому рекламный бонус не положен (не больше 1 000 ₽ на клиента)
  await attachAd(user.id);
  await linkLeadOnRegister(user.id, phone).catch(() => undefined);
  await import("./certificates").then((m) => m.bindForUser(user.id, phone)).catch(() => undefined);
  await audit(user.id, "auth.register", ipHash);
  return { ok: true, userId: user.id, isNew: true };
}

async function createUser(phone: string, ipHash: string) {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      return await prisma.user.create({
        data: {
          phone,
          referralCode: generateReferralCode(),
          roles: { create: [{ role: "client" }] },
          consents: {
            create: [
              { kind: "terms", version: CONSENT_VERSION, ipHash },
              { kind: "privacy", version: CONSENT_VERSION, ipHash },
              { kind: "personal_data", version: CONSENT_VERSION, ipHash },
            ],
          },
        },
      });
    } catch (e) {
      // Совпал реферальный код — пробуем другой; совпал телефон — пользователь уже создан параллельно.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
        const byPhone = await prisma.user.findUnique({ where: { phone } });
        if (byPhone) return byPhone;
        continue;
      }
      throw e;
    }
  }
  throw new Error("could not allocate referral code");
}

async function audit(actorId: string, action: string, ipHash: string) {
  await prisma.auditLog.create({ data: { actorId, action, entityType: "user", entityId: actorId, ipHash } });
}
