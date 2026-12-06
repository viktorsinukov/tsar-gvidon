/**
 * Шифрование чувствительных полей в базе (ТЗ 13; задача «Шифрование персональных данных»):
 * документы партнёров, реквизиты, VIN, секреты 2FA, анкеты здоровья.
 * Только для сервера.
 *
 * AES-256-GCM: шифрует и проверяет целостность. Формат: [версия 1][id ключа 1][iv 12][tag 16][шифротекст].
 * Контекст (например, "staff_totp:<userId>") участвует в проверке целостности (AAD):
 * шифротекст, переставленный в чужую строку или чужое поле, не расшифруется.
 * Набор ключей позволяет ротацию: новые записи — текущим ключом, старые читаются по своему id.
 * В облаке ключи данных выдаёт KMS (envelope encryption); здесь — уже расшифрованные ключи.
 */
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const VERSION = 1;
const IV_LEN = 12;
const TAG_LEN = 16;
const HEADER = 2 + IV_LEN + TAG_LEN;

export interface Keyring {
  currentId: number;
  keys: ReadonlyMap<number, Buffer>;
}

export class DecryptionError extends Error {
  override name = "DecryptionError";
}

/**
 * Разбирает переменную окружения вида "1:<base64 32 байта>,2:<base64>".
 * Текущим считается ключ с наибольшим id.
 */
export function parseKeyring(spec: string): Keyring {
  const keys = new Map<number, Buffer>();
  for (const part of spec.split(",").map((s) => s.trim()).filter(Boolean)) {
    const m = /^(\d{1,3}):([A-Za-z0-9+/=_-]+)$/.exec(part);
    if (!m) throw new Error("invalid keyring entry");
    const id = Number(m[1]);
    if (id < 1 || id > 255) throw new Error("key id must be 1..255");
    const key = Buffer.from(m[2] as string, "base64");
    if (key.length !== 32) throw new Error(`key ${id} must be 32 bytes`);
    if (keys.has(id)) throw new Error(`duplicate key id ${id}`);
    keys.set(id, key);
  }
  if (keys.size === 0) throw new Error("keyring is empty");
  return { currentId: Math.max(...keys.keys()), keys };
}

export function encryptField(ring: Keyring, plaintext: string | Buffer, context: string): Buffer {
  const key = ring.keys.get(ring.currentId);
  if (!key) throw new Error("current key missing");
  const iv = randomBytes(IV_LEN);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(context, "utf8"));
  const body = Buffer.concat([cipher.update(typeof plaintext === "string" ? Buffer.from(plaintext, "utf8") : plaintext), cipher.final()]);
  return Buffer.concat([Buffer.from([VERSION, ring.currentId]), iv, cipher.getAuthTag(), body]);
}

export function decryptField(ring: Keyring, blob: Uint8Array, context: string): Buffer {
  const buf = Buffer.from(blob);
  if (buf.length < HEADER || buf[0] !== VERSION) throw new DecryptionError("unsupported ciphertext");
  const key = ring.keys.get(buf[1] as number);
  if (!key) throw new DecryptionError("unknown key id");
  const iv = buf.subarray(2, 2 + IV_LEN);
  const tag = buf.subarray(2 + IV_LEN, HEADER);
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAAD(Buffer.from(context, "utf8"));
  decipher.setAuthTag(tag);
  try {
    return Buffer.concat([decipher.update(buf.subarray(HEADER)), decipher.final()]);
  } catch {
    throw new DecryptionError("integrity check failed");
  }
}

export function decryptFieldText(ring: Keyring, blob: Uint8Array, context: string): string {
  return decryptField(ring, blob, context).toString("utf8");
}

/** Нужно ли перешифровать запись текущим ключом (после ротации). */
export function needsReencryption(ring: Keyring, blob: Uint8Array): boolean {
  return blob[1] !== ring.currentId;
}
