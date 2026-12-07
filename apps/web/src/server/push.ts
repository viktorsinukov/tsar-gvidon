import "server-only";
import { appendFile } from "node:fs/promises";
import { prisma } from "@gvidon/db";
import { allowedPushEndpoint, encryptPayload, vapidAuthorization } from "@gvidon/shared/server";
import { env } from "./env";
import { wants } from "./notifyPrefs";
import type { NotifyEvent } from "@gvidon/shared";

/**
 * Пуш-уведомления в браузере (Web Push). Без сторонних сервисов: сообщение шифруется ключом подписки (RFC 8291),
 * push-сервис браузера видит только зашифрованный текст. В уведомлениях — без телефонов и адресов.
 */
export function pushEnabled(): boolean {
  return env().WEBPUSH_PROVIDER !== "off";
}

export function pushPublicKey(): string | null {
  return pushEnabled() ? env().WEBPUSH_PUBLIC_KEY : null;
}

export interface PushMessage {
  title: string;
  body: string;
  url: string;
}

async function deliver(sub: { id: string; endpoint: string; p256dh: string; auth: string }, msg: PushMessage) {
  const e = env();
  const payload = encryptPayload({ p256dh: sub.p256dh, auth: sub.auth }, JSON.stringify(msg));
  const authorization = vapidAuthorization(sub.endpoint, e.WEBPUSH_SUBJECT, { publicKey: e.WEBPUSH_PUBLIC_KEY, privateKey: e.WEBPUSH_PRIVATE_KEY });
  if (e.WEBPUSH_PROVIDER === "file") {
    await appendFile(e.WEBPUSH_FILE_PATH, JSON.stringify({ endpoint: sub.endpoint, authorization, body: payload.toString("base64"), at: new Date().toISOString() }) + "\n", { mode: 0o600 });
    return;
  }
  const res = await fetch(sub.endpoint, {
    method: "POST",
    headers: { authorization, "content-encoding": "aes128gcm", "content-type": "application/octet-stream", ttl: "86400", urgency: "high" },
    body: new Uint8Array(payload),
    redirect: "error",
    signal: AbortSignal.timeout(5_000),
  });
  if (res.status === 404 || res.status === 410) await prisma.pushSubscription.delete({ where: { id: sub.id } }).catch(() => undefined);
  else if (!res.ok) await prisma.pushSubscription.update({ where: { id: sub.id }, data: { failures: { increment: 1 } } }).catch(() => undefined);
}

/** Уведомить пользователя на всех его устройствах. Ошибки не мешают основному действию. */
export async function notifyUser(userId: string, msg: PushMessage, event?: NotifyEvent): Promise<void> {
  if (!pushEnabled()) return;
  if (event && !(await wants(userId, event, "push"))) return;
  const subs = await prisma.pushSubscription.findMany({ where: { userId, failures: { lt: 5 } }, take: 10 });
  await Promise.all(subs.map((s) => deliver(s, msg).catch(() => undefined)));
}

export async function saveSubscription(userId: string, sub: { endpoint: string; p256dh: string; auth: string }): Promise<boolean> {
  if (!allowedPushEndpoint(sub.endpoint)) return false;
  try {
    encryptPayload(sub, "check"); // ключи подписки корректны
  } catch {
    return false;
  }
  await prisma.pushSubscription.upsert({ where: { endpoint: sub.endpoint }, create: { userId, ...sub }, update: { userId, p256dh: sub.p256dh, auth: sub.auth, failures: 0 } });
  const extra = await prisma.pushSubscription.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, skip: 10, select: { id: true } });
  if (extra.length) await prisma.pushSubscription.deleteMany({ where: { id: { in: extra.map((x) => x.id) } } });
  return true;
}
