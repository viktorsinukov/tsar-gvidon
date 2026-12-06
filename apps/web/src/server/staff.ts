import "server-only";
import { securityEvent } from "@/lib/securityLog";
import { prisma, type StaffRole } from "@gvidon/db";
import { ipAllowed, parseAllowlist } from "@gvidon/shared";
import { decryptFieldText, encryptField, generateTotpSecret, verifyTotp } from "@gvidon/shared/server";
import { clientIp, hashIp } from "./crypto";
import { env } from "./env";
import { keyring } from "./keyring";
import { currentSession, type CurrentSession } from "./session";

/** Код 2FA действует в сессии 12 часов, потом нужно ввести заново. */
export const SECOND_FACTOR_TTL_MS = 12 * 3_600_000;
const MAX_FAILS = 5;
const FAIL_WINDOW_MS = 15 * 60_000;

const totpContext = (userId: string) => `staff_totp:${userId}`;

export type StaffState =
  | { kind: "anonymous" }
  | { kind: "not_staff"; session: CurrentSession }
  | { kind: "needs_setup"; session: CurrentSession; staffRoles: StaffRole[] }
  | { kind: "needs_code"; session: CurrentSession; staffRoles: StaffRole[] }
  | { kind: "ok"; session: CurrentSession; staffRoles: StaffRole[] };

export async function staffState(): Promise<StaffState> {
  const session = await currentSession();
  if (!session) return { kind: "anonymous" };
  const [roles, factor, s] = await Promise.all([
    prisma.staffMember.findMany({ where: { userId: session.userId }, select: { role: true } }),
    prisma.staffSecondFactor.findUnique({ where: { userId: session.userId }, select: { confirmedAt: true } }),
    prisma.session.findUnique({ where: { id: session.id }, select: { secondFactorAt: true } }),
  ]);
  const staffRoles = roles.map((r) => r.role);
  if (staffRoles.length === 0) return { kind: "not_staff", session };
  if (!factor?.confirmedAt) return { kind: "needs_setup", session, staffRoles };
  const fresh = s?.secondFactorAt && Date.now() - s.secondFactorAt.getTime() < SECOND_FACTOR_TTL_MS;
  if (!fresh) return { kind: "needs_code", session, staffRoles };
  return { kind: "ok", session, staffRoles };
}

/** Повторная проверка сети на сервере — на случай, если запрос обошёл middleware. */
export function adminNetworkAllowed(headers: Headers): boolean {
  const nets = parseAllowlist(env().ADMIN_ALLOWED_IPS);
  return nets.length === 0 || ipAllowed(clientIp(headers), nets);
}

/** Для API админки: сотрудник с действующим вторым фактором и нужной ролью. */
export async function requireStaff(headers: Headers, allowed?: readonly StaffRole[]) {
  if (!adminNetworkAllowed(headers)) return null;
  const st = await staffState();
  if (st.kind !== "ok") return null;
  if (allowed && !st.staffRoles.some((r) => allowed.includes(r) || r === "admin")) return null;
  return st;
}

/** Создаёт (или возвращает существующий неподтверждённый) секрет 2FA. */
export async function ensurePendingSecret(userId: string): Promise<string | null> {
  const existing = await prisma.staffSecondFactor.findUnique({ where: { userId } });
  if (existing?.confirmedAt) return null;
  if (existing) return decryptFieldText(keyring(), existing.secretEnc, totpContext(userId));
  const secret = generateTotpSecret();
  await prisma.staffSecondFactor.create({
    data: { userId, secretEnc: new Uint8Array(encryptField(keyring(), secret, totpContext(userId))) },
  });
  await audit(userId, "admin.2fa.secret_created", null);
  return secret;
}

async function recentFails(userId: string): Promise<number> {
  return prisma.auditLog.count({
    where: { actorId: userId, action: "admin.2fa.fail", createdAt: { gt: new Date(Date.now() - FAIL_WINDOW_MS) } },
  });
}

export type CodeResult = { ok: true } | { ok: false; error: "invalid_code" | "too_many_attempts" | "not_ready" };

/**
 * Проверка кода: при confirm=true — подтверждение настройки, иначе — вход.
 * Шаг кода сохраняется атомарно: один и тот же код дважды не сработает.
 */
export async function checkSecondFactor(session: CurrentSession, code: string, headers: Headers, confirm: boolean): Promise<CodeResult> {
  const ipHash = hashIp(clientIp(headers));
  if ((await recentFails(session.userId)) >= MAX_FAILS) return { ok: false, error: "too_many_attempts" };
  const factor = await prisma.staffSecondFactor.findUnique({ where: { userId: session.userId } });
  if (!factor || (confirm ? factor.confirmedAt !== null : factor.confirmedAt === null)) return { ok: false, error: "not_ready" };

  const secret = decryptFieldText(keyring(), factor.secretEnc, totpContext(session.userId));
  const step = verifyTotp(secret, code, new Date(), factor.lastUsedStep);
  if (step === null) {
    await audit(session.userId, "admin.2fa.fail", ipHash);
    securityEvent("staff_2fa_failed", { reason: "bad_totp" });
    return { ok: false, error: "invalid_code" };
  }
  const claimed = await prisma.staffSecondFactor.updateMany({
    where: { userId: session.userId, OR: [{ lastUsedStep: null }, { lastUsedStep: { lt: step } }] },
    data: { lastUsedStep: step, ...(confirm ? { confirmedAt: new Date() } : {}) },
  });
  if (claimed.count === 0) {
    await audit(session.userId, "admin.2fa.fail", ipHash);
    securityEvent("staff_2fa_failed", { reason: "bad_totp" });
    return { ok: false, error: "invalid_code" };
  }
  await prisma.session.update({ where: { id: session.id }, data: { secondFactorAt: new Date() } });
  await audit(session.userId, confirm ? "admin.2fa.confirmed" : "admin.2fa.ok", ipHash);
  return { ok: true };
}

export async function audit(actorId: string | null, action: string, ipHash: string | null, data: Record<string, unknown> = {}, entity?: { type: string; id?: string }) {
  await prisma.auditLog.create({
    data: {
      actorId,
      action,
      entityType: entity?.type ?? "user",
      entityId: entity?.id ?? actorId,
      ipHash,
      data: data as object,
    },
  });
}
