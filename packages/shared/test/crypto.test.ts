import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import {
  base32Decode,
  base32Encode,
  generateTotpSecret,
  hotp,
  otpauthUri,
  totpAt,
  totpStep,
  verifyTotp,
} from "../src/auth/totp";
import { DecryptionError, decryptFieldText, encryptField, needsReencryption, parseKeyring } from "../src/crypto/fieldEncryption";
import { ipAllowed, parseAllowlist, parseIp } from "../src/net/ipAllowlist";

test("base32 туда и обратно", () => {
  for (let i = 0; i < 50; i++) {
    const b = randomBytes(1 + (i % 30));
    assert.deepEqual(base32Decode(base32Encode(b)), b);
  }
  assert.equal(base32Encode(Buffer.from("foobar")), "MZXW6YTBOI");
  assert.throws(() => base32Decode("0189"));
});

test("TOTP: эталонные значения RFC 6238 (SHA1)", () => {
  const secret = base32Encode(Buffer.from("12345678901234567890"));
  const cases: Array<[number, string]> = [
    [59, "94287082"],
    [1111111109, "07081804"],
    [1111111111, "14050471"],
    [1234567890, "89005924"],
    [2000000000, "69279037"],
  ];
  for (const [t, expected] of cases) {
    assert.equal(totpAt(secret, new Date(t * 1000), 8), expected, `t=${t}`);
  }
  assert.equal(hotp(Buffer.from("12345678901234567890"), 0n), "755224"); // RFC 4226
});

test("TOTP: допуск ±30 с и защита от повторного использования", () => {
  const secret = generateTotpSecret();
  const now = new Date("2026-12-06T12:00:10Z");
  const code = totpAt(secret, now);
  const step = verifyTotp(secret, code, now);
  assert.equal(step, totpStep(now));
  assert.equal(verifyTotp(secret, code, new Date(now.getTime() + 30_000)), totpStep(now)); // часы спешат
  assert.equal(verifyTotp(secret, code, new Date(now.getTime() + 90_000)), null); // слишком поздно
  assert.equal(verifyTotp(secret, code, now, step), null); // тот же код второй раз
  assert.equal(verifyTotp(secret, "12345", now), null);
  assert.equal(verifyTotp(secret, "abcdef", now), null);
});

test("ссылка otpauth для приложения", () => {
  const uri = otpauthUri("JBSWY3DPEHPK3PXP", "+79123456714");
  assert.match(uri, /^otpauth:\/\/totp\//);
  assert.ok(uri.includes("secret=JBSWY3DPEHPK3PXP"));
  assert.ok(uri.includes("period=30"));
});

const k1 = randomBytes(32).toString("base64");
const k2 = randomBytes(32).toString("base64");

test("шифрование полей: туда и обратно, каждый раз новый шифротекст", () => {
  const ring = parseKeyring(`1:${k1}`);
  const a = encryptField(ring, "паспорт 4510 123456", "partner_doc:u1");
  const b = encryptField(ring, "паспорт 4510 123456", "partner_doc:u1");
  assert.notDeepEqual(a, b);
  assert.ok(!a.toString("utf8").includes("4510"));
  assert.equal(decryptFieldText(ring, a, "partner_doc:u1"), "паспорт 4510 123456");
});

test("шифротекст нельзя перенести в чужую запись или изменить", () => {
  const ring = parseKeyring(`1:${k1}`);
  const blob = encryptField(ring, "secret", "staff_totp:user-a");
  assert.throws(() => decryptFieldText(ring, blob, "staff_totp:user-b"), DecryptionError);
  const tampered = Buffer.from(blob);
  tampered[tampered.length - 1] = (tampered[tampered.length - 1] as number) ^ 1;
  assert.throws(() => decryptFieldText(ring, tampered, "staff_totp:user-a"), DecryptionError);
  assert.throws(() => decryptFieldText(ring, Buffer.from([9, 1, 2]), "x"), DecryptionError);
});

test("ротация ключей: старое читается, новое пишется новым ключом", () => {
  const old = parseKeyring(`1:${k1}`);
  const blob = encryptField(old, "VIN XTA21150064123456", "vehicle:v1");
  const rotated = parseKeyring(`1:${k1},2:${k2}`);
  assert.equal(rotated.currentId, 2);
  assert.equal(decryptFieldText(rotated, blob, "vehicle:v1"), "VIN XTA21150064123456");
  assert.equal(needsReencryption(rotated, blob), true);
  assert.equal(needsReencryption(rotated, encryptField(rotated, "x", "c")), false);
  assert.throws(() => decryptFieldText(parseKeyring(`2:${k2}`), blob, "vehicle:v1"), DecryptionError);
});

test("неверные ключи отвергаются", () => {
  assert.throws(() => parseKeyring(""));
  assert.throws(() => parseKeyring("1:c2hvcnQ="));
  assert.throws(() => parseKeyring(`0:${k1}`));
  assert.throws(() => parseKeyring(`1:${k1},1:${k2}`));
});

test("белый список сетей для админки: IPv4 и IPv6", () => {
  const list = parseAllowlist("203.0.113.0/24, 198.51.100.7, 2001:db8::/32, 10.0.0.0/8");
  assert.ok(ipAllowed("203.0.113.55", list));
  assert.ok(ipAllowed("198.51.100.7", list));
  assert.ok(!ipAllowed("198.51.100.8", list));
  assert.ok(ipAllowed("10.200.3.4", list));
  assert.ok(ipAllowed("2001:db8:abcd::1", list));
  assert.ok(!ipAllowed("2001:db9::1", list));
  assert.ok(ipAllowed("::ffff:203.0.113.9", list));
  assert.ok(!ipAllowed("unknown", list));
  assert.ok(!ipAllowed("", list));
  assert.equal(parseIp("::1")?.v, 6);
  assert.throws(() => parseAllowlist("300.1.1.1/8"));
  assert.throws(() => parseAllowlist("10.0.0.0/33"));
});

test("список сетей: «;» и пробелы тоже разделители (yc CLI режет запятые)", () => {
  const list = parseAllowlist("203.0.113.0/24;198.51.100.7 10.0.0.0/8");
  assert.equal(list.length, 3);
  assert.ok(ipAllowed("10.1.2.3", list));
});
