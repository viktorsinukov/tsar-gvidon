import "server-only";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { prisma } from "@gvidon/db";
import { SYSTEM_ROLES, effectivePermissions, type Permission } from "@gvidon/shared";
import { env } from "./env";

/**
 * Вход в CRM: одноразовый пропуск из админки (60 с) → своя сессия CRM на 8 часов,
 * привязанная к сессии админки. Права пересчитываются на каждый запрос по общей матрице —
 * снятая роль или закрытая сессия админки сразу закрывают и CRM.
 */
export const CRM_COOKIE = "__Host-gv_crm";
const SESSION_TTL_MS = 8 * 3_600_000;
const TOUCH_MS = 5 * 60_000;

const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");

export function clientIp(headers: Headers): string {
  if (env().TRUST_PROXY === "1") {
    const first = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
    if (first) return first;
  }
  return headers.get("x-real-ip") ?? "unknown";
}
export const hashIp = (ip: string) => createHmac("sha256", env().SESSION_SECRET).update(`ip:${ip}`).digest("hex").slice(0, 32);

/** Журнал: CRM может только дописывать (без чтения), поэтому без RETURNING. */
export async function audit(actorId: string, action: string, ipHash: string | null, data: Record<string, unknown> = {}) {
  await prisma.$executeRaw`
    INSERT INTO audit_log (actor_id, action, entity_type, entity_id, data, ip_hash)
    VALUES (${actorId}::uuid, ${action}, 'crm', ${actorId}, ${JSON.stringify(data)}::jsonb, ${ipHash})`;
}

type StaffRow = { user_id: string; name: string | null; status: string; system_roles: string[]; custom_permissions: string[]; custom_roles: string[] };

async function staffRow(userId: string): Promise<StaffRow | null> {
  const rows = await prisma.$queryRaw<StaffRow[]>`SELECT * FROM crm_staff_access_v WHERE user_id = ${userId}::uuid`;
  return rows[0] ?? null;
}

async function adminSessionActive(id: string): Promise<boolean> {
  const rows = await prisma.$queryRaw<{ active: boolean }[]>`SELECT active FROM crm_admin_session_v WHERE id = ${id}::uuid`;
  return rows[0]?.active === true;
}

/** В CRM пускаем продажи (сделки) и поддержку (входящие); дальше каждый раздел проверяет своё право. */
const crmAllowed = (p: Set<Permission>) => p.has("crm.view") || p.has("inbox.view");

export type SsoResult = { ok: true } | { ok: false; reason: "invalid" | "no_access" };

/** Погасить пропуск (атомарно — второй раз не сработает) и открыть сессию CRM. */
export async function consumeSso(token: string, headers: Headers): Promise<SsoResult> {
  if (!token || token.length > 100) return { ok: false, reason: "invalid" };
  const tokenHash = sha256(token);
  const row = await prisma.crmSsoToken.findUnique({ where: { tokenHash } });
  if (!row || row.usedAt || row.expiresAt.getTime() <= Date.now()) return { ok: false, reason: "invalid" };
  const claimed = await prisma.crmSsoToken.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } });
  if (claimed.count === 0) return { ok: false, reason: "invalid" };
  const staff = await staffRow(row.userId);
  const perms = staff ? effectivePermissions(staff.system_roles, [staff.custom_permissions]) : new Set<Permission>();
  if (!staff || staff.status !== "active" || !crmAllowed(perms) || !(await adminSessionActive(row.adminSessionId))) {
    return { ok: false, reason: "no_access" };
  }
  const session = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await prisma.crmSession.create({ data: { tokenHash: sha256(session), userId: row.userId, adminSessionId: row.adminSessionId, expiresAt } });
  (await cookies()).set(CRM_COOKIE, session, { httpOnly: true, secure: true, sameSite: "lax", path: "/", expires: expiresAt });
  await audit(row.userId, "crm.login", hashIp(clientIp(headers)));
  return { ok: true };
}

export interface CrmUser {
  sessionId: string;
  userId: string;
  name: string | null;
  roles: string[];
  perms: Set<Permission>;
}

/** Текущий сотрудник CRM или null (нет сессии, истекла, роль снята, сессия админки закрыта). */
export async function currentUser(): Promise<CrmUser | null> {
  const token = (await cookies()).get(CRM_COOKIE)?.value;
  if (!token || token.length > 100) return null;
  const s = await prisma.crmSession.findUnique({ where: { tokenHash: sha256(token) } });
  if (!s || s.revokedAt || s.expiresAt.getTime() <= Date.now()) return null;
  const [staff, adminOk] = await Promise.all([staffRow(s.userId), adminSessionActive(s.adminSessionId)]);
  if (!staff || staff.status !== "active" || !adminOk) return null;
  const perms = effectivePermissions(staff.system_roles, [staff.custom_permissions]);
  if (!crmAllowed(perms)) return null;
  if (Date.now() - s.lastSeenAt.getTime() > TOUCH_MS) await prisma.crmSession.update({ where: { id: s.id }, data: { lastSeenAt: new Date() } });
  const titles = staff.system_roles.map((r) => (SYSTEM_ROLES as Record<string, { title: string }>)[r]?.title ?? r);
  return { sessionId: s.id, userId: s.userId, name: staff.name, roles: [...titles, ...staff.custom_roles], perms };
}

export async function logout(headers: Headers): Promise<void> {
  const jar = await cookies();
  const token = jar.get(CRM_COOKIE)?.value;
  if (token) {
    const s = await prisma.crmSession.findUnique({ where: { tokenHash: sha256(token) }, select: { id: true, userId: true } });
    if (s) {
      await prisma.crmSession.update({ where: { id: s.id }, data: { revokedAt: new Date() } });
      await audit(s.userId, "crm.logout", hashIp(clientIp(headers)));
    }
  }
  jar.delete(CRM_COOKIE);
}
