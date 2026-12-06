import { test } from "node:test";
import assert from "node:assert/strict";
import { createDecipheriv, createECDH, createPublicKey, randomBytes, verify } from "node:crypto";
import { allowedPushEndpoint, deriveKeys, encryptPayload, fromB64u, generateVapidKeys, vapidAuthorization } from "../src/push/webpush";

/** Сторона браузера: расшифровка по RFC 8291 из ключа подписки. */
function uaDecrypt(body: Buffer, uaPrivate: Buffer, uaPublic: Buffer, auth: Buffer): string {
  const salt = body.subarray(0, 16);
  const rs = body.readUInt32BE(16);
  const idlen = body.readUInt8(20);
  const asPublic = body.subarray(21, 21 + idlen);
  const ecdh = createECDH("prime256v1");
  ecdh.setPrivateKey(uaPrivate);
  const { cek, nonce } = deriveKeys(ecdh.computeSecret(asPublic), auth, uaPublic, asPublic, salt);
  const ct = body.subarray(21 + idlen);
  assert.ok(ct.length <= rs);
  const d = createDecipheriv("aes-128-gcm", cek, nonce);
  d.setAuthTag(ct.subarray(ct.length - 16));
  const padded = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
  let end = padded.length - 1;
  while (end >= 0 && padded[end] === 0) end--;
  assert.equal(padded[end], 2, "последний блок помечен разделителем 0x02");
  return padded.subarray(0, end).toString("utf8");
}

function browserSubscription() {
  const ua = createECDH("prime256v1");
  ua.generateKeys();
  const auth = randomBytes(16);
  return { ua, auth, keys: { p256dh: ua.getPublicKey().toString("base64url"), auth: auth.toString("base64url") } };
}

test("шифрование aes128gcm расшифровывается браузером; заголовок по RFC 8188", () => {
  const s = browserSubscription();
  const msg = JSON.stringify({ title: "Новая заявка №12", body: "Баня «Кедр», 12 декабря" });
  const body = encryptPayload(s.keys, msg);
  assert.equal(body.readUInt32BE(16), 4096);
  assert.equal(body.readUInt8(20), 65);
  assert.equal(uaDecrypt(body, s.ua.getPrivateKey(), s.ua.getPublicKey(), s.auth), msg);
  // Чужой секрет — расшифровать нельзя
  assert.throws(() => uaDecrypt(body, s.ua.getPrivateKey(), s.ua.getPublicKey(), randomBytes(16)));
  // Каждое сообщение — новая соль и новый ключ сервера
  assert.notDeepEqual(encryptPayload(s.keys, msg).subarray(0, 86), encryptPayload(s.keys, msg).subarray(0, 86));
});

test("совпадает с примером из RFC 8291, раздел 5 (байт в байт)", () => {
  const body = encryptPayload(
    { p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", auth: "BTBZMqHH6r4Tts7J_aSIgg" },
    "When I grow up, I want to be a watermelon",
    { asKeys: { privateKey: fromB64u("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw") }, salt: fromB64u("DGv6ra1nlYgDCS1FRnbzlw") },
  );
  assert.equal(
    body.toString("base64url"),
    "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
  );
});

test("ключи подписки проверяются, большие сообщения отклоняются", () => {
  assert.throws(() => encryptPayload({ p256dh: "AAAA", auth: "BBBB" }, "x"), /bad_subscription_keys/);
  assert.throws(() => encryptPayload(browserSubscription().keys, "я".repeat(3000)), /payload_too_large/);
});

test("VAPID: JWT ES256 с aud push-сервиса проверяется открытым ключом", () => {
  const k = generateVapidKeys();
  const h = vapidAuthorization("https://fcm.googleapis.com/fcm/send/abc", "mailto:admin@example.ru", k, Date.UTC(2026, 11, 6));
  const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(h)!;
  assert.ok(m);
  assert.equal(m[4], k.publicKey);
  const claims = JSON.parse(fromB64u(m[2]!).toString()) as { aud: string; exp: number; sub: string };
  assert.deepEqual(claims, { aud: "https://fcm.googleapis.com", exp: Date.UTC(2026, 11, 6) / 1000 + 43200, sub: "mailto:admin@example.ru" });
  const pub = fromB64u(k.publicKey);
  const key = createPublicKey({ key: { kty: "EC", crv: "P-256", x: pub.subarray(1, 33).toString("base64url"), y: pub.subarray(33).toString("base64url") }, format: "jwk" });
  assert.ok(verify("sha256", Buffer.from(`${m[1]}.${m[2]}`), { key, dsaEncoding: "ieee-p1363" }, fromB64u(m[3]!)));
});

test("отправка только на push-сервисы браузеров", () => {
  assert.ok(allowedPushEndpoint("https://fcm.googleapis.com/fcm/send/abc"));
  assert.ok(allowedPushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/abc"));
  assert.ok(allowedPushEndpoint("https://web.push.apple.com/abc"));
  for (const u of ["http://fcm.googleapis.com/x", "https://evil.com/fcm.googleapis.com", "https://fcm.googleapis.com.evil.com/x", "https://127.0.0.1/x", "https://fcm.googleapis.com:8443/x"]) assert.equal(allowedPushEndpoint(u), false, u);
});
