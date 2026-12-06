import "server-only";
import { cookies } from "next/headers";
import { prisma, type Role } from "@gvidon/db";
import { DEFAULT_SETTINGS } from "@gvidon/shared";
import { randomToken, sha256 } from "./crypto";

/**
 * Сессии: в cookie — случайный токен (256 бит), в базе — только его SHA-256.
 * Cookie: __Host- (только наш домен, только HTTPS, путь /), HttpOnly (недоступна JS),
 * SameSite=Lax (не уходит с чужих сайтов при POST). Сессию можно отозвать из профиля.
 */
export const SESSION_COOKIE = "__Host-gv_session";
const TOUCH_INTERVAL_MS = 5 * 60_000;

export interface CurrentSession {
  id: string;
  userId: string;
  activeRole: Role;
  roles: Role[];
  phone: string;
  name: string | null;
}

export async function createSession(userId: string, meta: { userAgent: string | null; ipHash: string }) {
  const token = randomToken();
  const ttlMs = DEFAULT_SETTINGS.auth.sessionTtlDays * 86_400_000;
  const expiresAt = new Date(Date.now() + ttlMs);
  await prisma.session.create({
    data: {
      userId,
      tokenHash: sha256(token),
      userAgent: meta.userAgent?.slice(0, 300) ?? null,
      ipHash: meta.ipHash,
      expiresAt,
    },
  });
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

export async function currentSession(): Promise<CurrentSession | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token || token.length > 100) return null;
  const s = await prisma.session.findUnique({
    where: { tokenHash: sha256(token) },
    include: { user: { include: { roles: true } } },
  });
  if (!s || s.revokedAt || s.expiresAt.getTime() <= Date.now() || s.user.status !== "active") return null;
  if (Date.now() - s.lastSeenAt.getTime() > TOUCH_INTERVAL_MS) {
    await prisma.session.update({ where: { id: s.id }, data: { lastSeenAt: new Date() } });
  }
  return {
    id: s.id,
    userId: s.userId,
    activeRole: s.activeRole,
    roles: s.user.roles.map((r) => r.role),
    phone: s.user.phone,
    name: s.user.name,
  };
}

export async function revokeCurrentSession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    await prisma.session.updateMany({ where: { tokenHash: sha256(token), revokedAt: null }, data: { revokedAt: new Date() } });
  }
  jar.delete(SESSION_COOKIE);
}
