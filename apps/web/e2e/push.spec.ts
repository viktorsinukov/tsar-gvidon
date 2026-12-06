import { createDecipheriv, createECDH, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { PUSH_FILE } from "../playwright.config";
import { call, iso, login, mskLocal, publishedBath, randomPhone } from "./helpers";

/** Расшифровка как в браузере (RFC 8291) — проверяем, что сервер шифрует для ключей подписки. */
async function hkdf(key: Buffer, data: Buffer) {
  const { createHmac } = await import("node:crypto");
  return createHmac("sha256", key).update(data).digest();
}
async function decrypt(body: Buffer, ua: ReturnType<typeof createECDH>, auth: Buffer): Promise<string> {
  const salt = body.subarray(0, 16);
  const asPublic = body.subarray(21, 86);
  const secret = ua.computeSecret(asPublic);
  const prkKey = await hkdf(auth, secret);
  const ikm = await hkdf(prkKey, Buffer.concat([Buffer.from("WebPush: info\0", "latin1"), ua.getPublicKey(), asPublic, Buffer.from([1])]));
  const prk = await hkdf(salt, ikm);
  const cek = (await hkdf(prk, Buffer.from("Content-Encoding: aes128gcm\0\x01", "latin1"))).subarray(0, 16);
  const nonce = (await hkdf(prk, Buffer.from("Content-Encoding: nonce\0\x01", "latin1"))).subarray(0, 12);
  const ct = body.subarray(86);
  const d = createDecipheriv("aes-128-gcm", cek, nonce);
  d.setAuthTag(ct.subarray(ct.length - 16));
  const out = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
  return out.subarray(0, out.lastIndexOf(2)).toString("utf8");
}

async function pushesTo(endpoint: string) {
  const text = await readFile(PUSH_FILE, "utf8").catch(() => "");
  return text
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as { endpoint: string; authorization: string; body: string })
    .filter((p) => p.endpoint === endpoint);
}

test.describe("Пуш-уведомления в браузере", () => {
  test("подписка владельца, зашифрованное уведомление о заявке, VAPID, отписка", async ({ browser }) => {
    test.setTimeout(150_000);
    const { id: bathId, owner } = await publishedBath(browser, `Баня-пуш ${Date.now()}`, "198.51.100.180");

    // Кнопка в профиле есть
    await owner.goto("/account");
    // Кнопка показывается там, где браузер умеет пуши (в безголовом режиме Playwright их может не быть)
    const supported = await owner.evaluate(() => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window);
    // (безголовый Chromium по умолчанию запрещает уведомления — тогда блок объясняет, как разрешить)
    if (supported) await expect(owner.getByTestId("push-toggle")).toContainText(/Включить уведомления|запрещены в настройках/);
    else await expect(owner.getByTestId("push-toggle")).toHaveCount(0);
    // Манифест и service worker отдаются
    const manifest = (await (await owner.request.get("/manifest.webmanifest")).json()) as { short_name: string; icons: unknown[] };
    expect(manifest.short_name).toBe("Царь Гвидон");
    expect((await owner.request.get("/sw.js")).status()).toBe(200);

    // Подписка (как это делает браузер): ключи P-256 и секрет
    const ua = createECDH("prime256v1");
    ua.generateKeys();
    const auth = randomBytes(16);
    const endpoint = `https://fcm.googleapis.com/fcm/send/e2e-${Date.now()}`;
    const keys = { p256dh: ua.getPublicKey().toString("base64url"), auth: auth.toString("base64url") };
    expect((await call(owner, "POST", "/api/push/subscribe", { endpoint: "https://evil.example.com/push", keys })).status).toBe(422);
    expect((await call(owner, "POST", "/api/push/subscribe", { endpoint, keys })).status).toBe(201);

    // Клиент создаёт заявку → владельцу приходит пуш
    const clientCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.181" } });
    const client = await clientCtx.newPage();
    const phone = randomPhone();
    await login(client, phone);
    await expect(client).toHaveURL(/\/account$/);
    const o = await call(client, "POST", "/api/orders", { bathId, deliveryAt: iso(mskLocal(18, 12)), pickupAt: iso(mskLocal(19, 12)), selfPickup: false, address: { text: "Истра, ул. Секретная, 5", lat: 55.9196, lng: 36.8642 }, extras: [] });
    expect(o.status).toBe(201);

    await expect.poll(async () => (await pushesTo(endpoint)).length).toBe(1);
    const [p] = await pushesTo(endpoint);
    expect(p!.authorization).toMatch(/^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=[\w-]{87}$/);
    const claims = JSON.parse(Buffer.from(p!.authorization.split(".")[1]!, "base64url").toString()) as { aud: string };
    expect(claims.aud).toBe("https://fcm.googleapis.com");
    const msg = JSON.parse(await decrypt(Buffer.from(p!.body, "base64"), ua, auth)) as { title: string; body: string; url: string };
    expect(msg.title).toMatch(/^Новая заявка №\d+$/);
    expect(msg.url).toBe(`/owner/orders/${o.data.id as string}`);
    expect(JSON.stringify(msg)).not.toContain(phone);
    expect(JSON.stringify(msg)).not.toContain("Секретная");

    // Отписка — больше не приходит
    expect((await call(owner, "DELETE", "/api/push/subscribe", { endpoint })).status).toBe(200);
    expect((await call(owner, "POST", `/api/orders/${o.data.id as string}/confirm`)).status).toBe(200);
    await client.goto(`/account/orders/${o.data.id as string}`);
    expect((await pushesTo(endpoint)).length).toBe(1);
  });
});
