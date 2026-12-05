import { test } from "node:test";
import assert from "node:assert/strict";
import { checkChallenge, decideSend, generateOtp, hashOtp, verifyOtpHash } from "../src/auth/otp";
import {
  generateCertificateCode,
  generateReferralCode,
  isCertificateCode,
  isReferralCode,
  normalizeCertificateCode,
} from "../src/codes/codes";

const PEPPER = "test-pepper-test-pepper-test-pepper-0123456789";
const PHONE = "+79123456714";

test("код — 6 цифр", () => {
  for (let i = 0; i < 200; i++) assert.match(generateOtp(), /^\d{6}$/);
});

test("в базе хранится хэш, а не код; проверка работает", () => {
  const code = "042137";
  const h = hashOtp(PEPPER, PHONE, code);
  assert.ok(!h.includes(code));
  assert.equal(verifyOtpHash(PEPPER, PHONE, code, h), true);
  assert.equal(verifyOtpHash(PEPPER, PHONE, "042138", h), false);
  assert.equal(verifyOtpHash(PEPPER, "+79990000000", code, h), false); // код чужого номера
  assert.equal(verifyOtpHash(PEPPER, PHONE, "42137", h), false);
  assert.equal(verifyOtpHash(PEPPER, PHONE, code, "deadbeef"), false);
});

test("короткий секрет запрещён", () => {
  assert.throws(() => hashOtp("short", PHONE, "000000"));
});

test("код живёт 5 минут и даёт 5 попыток", () => {
  const createdAt = new Date("2026-12-05T12:00:00Z");
  assert.deepEqual(checkChallenge({ createdAt, attempts: 0, consumed: false }, new Date("2026-12-05T12:04:59Z")), { ok: true });
  assert.deepEqual(checkChallenge({ createdAt, attempts: 0, consumed: false }, new Date("2026-12-05T12:05:01Z")), { ok: false, reason: "expired" });
  assert.deepEqual(checkChallenge({ createdAt, attempts: 5, consumed: false }, createdAt), { ok: false, reason: "too_many_attempts" });
  assert.deepEqual(checkChallenge({ createdAt, attempts: 0, consumed: true }, createdAt), { ok: false, reason: "consumed" });
});

test("лимиты отправки: пауза 60 с, 5 на номер, 20 на IP в час", () => {
  const now = new Date("2026-12-05T12:00:00Z");
  const ago = (s: number) => new Date(now.getTime() - s * 1000);
  assert.deepEqual(decideSend(now, [], []), { ok: true });
  const cd = decideSend(now, [ago(20)], []);
  assert.equal(cd.ok, false);
  assert.equal(!cd.ok && cd.reason, "cooldown");
  assert.equal(!cd.ok && cd.retryAfterSeconds, 40);
  const pl = decideSend(now, [ago(3000), ago(2500), ago(2000), ago(1500), ago(100)], []);
  assert.equal(!pl.ok && pl.reason, "phone_limit");
  assert.equal(!pl.ok && pl.retryAfterSeconds, 600);
  const old = decideSend(now, [ago(3700), ago(3800), ago(3900), ago(4000), ago(4100)], []);
  assert.deepEqual(old, { ok: true });
  const ip = decideSend(now, [], Array.from({ length: 20 }, (_, i) => ago(100 + i)));
  assert.equal(!ip.ok && ip.reason, "ip_limit");
});

test("коды сертификатов и рефералов", () => {
  for (let i = 0; i < 200; i++) {
    const c = generateCertificateCode();
    assert.match(c, /^GVD-[A-Z2-9]{4}-[A-Z2-9]{2}$/);
    assert.ok(isCertificateCode(c));
    assert.ok(!/[01OIL]/.test(c.slice(4)));
    assert.ok(isReferralCode(generateReferralCode()));
  }
  assert.equal(normalizeCertificateCode("gvd abcd 23"), "GVD-ABCD-23");
  assert.equal(normalizeCertificateCode("ABCD23"), "GVD-ABCD-23");
  assert.equal(isCertificateCode("GVD-ABCD-2"), false);
});
