/**
 * Web Push без сторонних библиотек: шифрование сообщения (RFC 8291, aes128gcm по RFC 8188)
 * и подпись VAPID (RFC 8292, ES256). Только для сервера.
 */
import { createCipheriv, createECDH, createHmac, createPrivateKey, randomBytes, sign, type KeyObject } from "node:crypto";

const b64u = (b: Buffer | Uint8Array) => Buffer.from(b).toString("base64url");
export const fromB64u = (s: string) => Buffer.from(s, "base64url");

function hmac(key: Buffer, data: Buffer): Buffer {
  return createHmac("sha256", key).update(data).digest();
}

export interface PushKeys {
  /** Открытый ключ браузера P-256 (65 байт, несжатый), base64url. */
  p256dh: string;
  /** Секрет аутентификации подписки (16 байт), base64url. */
  auth: string;
}

/** Ключи CEK и NONCE (RFC 8291, 3.3–3.4) — общие для шифрования и расшифровки. */
export function deriveKeys(ecdhSecret: Buffer, authSecret: Buffer, uaPublic: Buffer, asPublic: Buffer, salt: Buffer) {
  const prkKey = hmac(authSecret, ecdhSecret);
  const keyInfo = Buffer.concat([Buffer.from("WebPush: info\0", "latin1"), uaPublic, asPublic]);
  const ikm = hmac(prkKey, Buffer.concat([keyInfo, Buffer.from([1])]));
  const prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.from("Content-Encoding: aes128gcm\0\x01", "latin1")).subarray(0, 16);
  const nonce = hmac(prk, Buffer.from("Content-Encoding: nonce\0\x01", "latin1")).subarray(0, 12);
  return { cek, nonce };
}

/** Зашифровать сообщение для подписки: один блок, rs = 4096. Возвращает тело запроса к push-сервису. */
export function encryptPayload(keys: PushKeys, plaintext: string, opts: { asKeys?: { privateKey: Buffer }; salt?: Buffer } = {}): Buffer {
  const uaPublic = fromB64u(keys.p256dh);
  const authSecret = fromB64u(keys.auth);
  if (uaPublic.length !== 65 || uaPublic[0] !== 4 || authSecret.length !== 16) throw new Error("bad_subscription_keys");
  const ecdh = createECDH("prime256v1");
  if (opts.asKeys) ecdh.setPrivateKey(opts.asKeys.privateKey);
  else ecdh.generateKeys();
  const asPublic = ecdh.getPublicKey();
  const secret = ecdh.computeSecret(uaPublic);
  const salt = opts.salt ?? randomBytes(16);
  const { cek, nonce } = deriveKeys(secret, authSecret, uaPublic, asPublic, salt);
  const data = Buffer.from(plaintext, "utf8");
  if (data.length > 3800) throw new Error("payload_too_large");
  const cipher = createCipheriv("aes-128-gcm", cek, nonce);
  const body = Buffer.concat([cipher.update(Buffer.concat([data, Buffer.from([2])])), cipher.final(), cipher.getAuthTag()]);
  const header = Buffer.alloc(21);
  salt.copy(header, 0);
  header.writeUInt32BE(4096, 16);
  header.writeUInt8(65, 20);
  return Buffer.concat([header, asPublic, body]);
}

export interface VapidKeys {
  publicKey: string; // base64url, 65 байт
  privateKey: string; // base64url, 32 байта (d)
}

function vapidKeyObject(k: VapidKeys): KeyObject {
  const pub = fromB64u(k.publicKey);
  if (pub.length !== 65 || pub[0] !== 4) throw new Error("bad_vapid_public_key");
  return createPrivateKey({ key: { kty: "EC", crv: "P-256", d: k.privateKey, x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33)) }, format: "jwk" });
}

/** Заголовок Authorization по VAPID для конкретного push-сервиса (aud — его origin), срок — 12 часов. */
export function vapidAuthorization(endpoint: string, subject: string, k: VapidKeys, now = Date.now()): string {
  const aud = new URL(endpoint).origin;
  const header = b64u(Buffer.from(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = b64u(Buffer.from(JSON.stringify({ aud, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject })));
  const signature = sign("sha256", Buffer.from(`${header}.${claims}`), { key: vapidKeyObject(k), dsaEncoding: "ieee-p1363" });
  return `vapid t=${header}.${claims}.${b64u(signature)}, k=${k.publicKey}`;
}

/** Push-сервисы браузеров: отправляем только туда (защита от SSRF через подставной endpoint). */
const PUSH_HOSTS = [/\.googleapis\.com$/, /^fcm\.googleapis\.com$/, /\.mozilla\.(com|org)$/, /\.notify\.windows\.com$/, /^web\.push\.apple\.com$/, /\.push\.apple\.com$/];

export function allowedPushEndpoint(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === "https:" && !u.port && raw.length <= 1000 && PUSH_HOSTS.some((r) => r.test(u.hostname));
  } catch {
    return false;
  }
}

/** Новая пара ключей VAPID (для настройки сервера). */
export function generateVapidKeys(): VapidKeys {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  return { publicKey: b64u(ecdh.getPublicKey()), privateKey: b64u(ecdh.getPrivateKey()) };
}
