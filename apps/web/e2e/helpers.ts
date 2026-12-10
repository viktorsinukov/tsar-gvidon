import { execFileSync } from "node:child_process";
import { createHmac } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import sharp from "sharp";
import { SMS_FILE } from "../playwright.config";

/** Уникальный тестовый номер +79XXXXXXXXX. */
/**
 * Адрес сотрудника для админки: случайный из 127.0.0.0/8 (разрешённая сеть в тестах).
 * Свой адрес у каждого входа — иначе общий лимит кодов на IP (20 в час) исчерпается на длинном прогоне.
 */
export function staffIp(): string {
  const b = () => 1 + Math.floor(Math.random() * 254);
  return `127.${b()}.${b()}.${b()}`;
}
export function randomPhone(): string {
  return "9" + Math.floor(100_000_000 + Math.random() * 899_999_999).toString();
}

/** Последнее SMS на номер, подходящее под шаблон (ждёт до 5 секунд). */
export async function lastSms(phone10: string, re: RegExp): Promise<string> {
  const normalized = "+7" + phone10;
  for (let i = 0; i < 20; i++) {
    const text = await readFile(SMS_FILE, "utf8").catch(() => "");
    const mine = text.trim().split("\n").filter(Boolean).map((l) => JSON.parse(l) as { phone: string; text: string }).filter((l) => l.phone === normalized && re.test(l.text)).at(-1);
    if (mine) return mine.text;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`no SMS matching ${re} for ${normalized}`);
}

/** Последний код, «отправленный» на номер (тестовый SMS-адаптер пишет в файл). */
export async function lastCode(phone10: string): Promise<string> {
  const normalized = "+7" + phone10;
  for (let i = 0; i < 20; i++) {
    const text = await readFile(SMS_FILE, "utf8").catch(() => "");
    const lines = text.trim().split("\n").filter(Boolean).map((l) => JSON.parse(l) as { phone: string; text: string });
    const mine = lines.filter((l) => l.phone === normalized).at(-1);
    const code = mine?.text.match(/\b(\d{6})\b/)?.[1];
    if (code) return code;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`no SMS for ${normalized}`);
}

export async function login(page: Page, phone10: string, opts: { consent?: boolean; terms?: boolean } = {}) {
  await page.goto("/login");
  await page.getByLabel("Телефон").fill(phone10);
  await page.getByRole("button", { name: "Получить код" }).click();
  await expect(page.getByLabel("Код из SMS")).toBeVisible();
  await page.getByLabel("Код из SMS").fill(await lastCode(phone10));
  await acceptSignup(page, { terms: opts.terms ?? opts.consent !== false, consent: opts.consent !== false });
  await page.getByRole("button", { name: "Войти" }).click();
}

/** Выдать роль сотрудника тем же скриптом, что и на сервере. */
export function grantStaff(phone10: string, role = "admin") {
  execFileSync("pnpm", ["--dir", "../..", "--filter", "@gvidon/db", "grant-staff", "+7" + phone10, role], { stdio: "pipe" });
}

/** TOTP (RFC 6238) — как приложение-аутентификатор на телефоне. */
export function totp(secretB32: string, at = Date.now()): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const ch of secretB32.replace(/\s/g, "").toUpperCase()) {
    value = (value << 5) | alphabet.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)));
  const mac = createHmac("sha1", Buffer.from(bytes)).update(counter).digest();
  const offset = (mac[mac.length - 1] as number) & 15;
  return ((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).toString().padStart(6, "0");
}

/** Сотрудник с подключённым 2FA, страница уже в админке. Нужен заголовок X-Forwarded-For из разрешённой сети. */
export async function staffWith2FA(page: Page, role = "moderator") {
  const phone = randomPhone();
  await login(page, phone);
  await expect(page).toHaveURL(/\/account$/);
  grantStaff(phone, role);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/2fa\/setup$/);
  const secret = ((await page.getByTestId("totp-secret").textContent()) ?? "").replace(/\s/g, "");
  await page.getByLabel("Код из приложения").fill(totp(secret));
  await page.getByRole("button", { name: "Подтвердить" }).click();
  await expect(page).toHaveURL(/\/admin$/);
  return phone;
}

/** Владелец: вход и подключение через форму «Стать владельцем». */
export async function becomeOwner(page: Page) {
  const phone = randomPhone();
  await login(page, phone);
  await expect(page).toHaveURL(/\/account$/);
  await page.getByRole("link", { name: "Стать владельцем" }).click();
  await page.getByLabel("Имя или название").fill("Иван Банников");
  await page.getByLabel("Правовой статус").selectOption("self_employed");
  await page.getByLabel("ИНН").fill("500100732259");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Подключиться" }).click();
  await expect(page).toHaveURL(/\/owner$/);
  return phone;
}

/** Первый вход: две отдельные галочки — условия сервиса и согласие на обработку ПДн (156-ФЗ). */
export async function acceptSignup(page: Page, opts: { terms?: boolean; consent?: boolean } = {}) {
  if (opts.terms !== false) await page.getByRole("checkbox", { name: /условия сервиса/ }).check();
  if (opts.consent !== false) await page.getByRole("checkbox", { name: /согласие на обработку/ }).check();
}

/** Вход на уже открытой странице входа (например, после редиректа из брони). */
export async function loginHere(page: Page, phone10: string) {
  await page.getByLabel("Телефон").fill(phone10);
  await page.getByRole("button", { name: "Получить код" }).click();
  await expect(page.getByLabel("Код из SMS")).toBeVisible();
  await page.getByLabel("Код из SMS").fill(await lastCode(phone10));
  await acceptSignup(page);
  await page.getByRole("button", { name: "Войти" }).click();
}

/** Локальное московское время через N дней: "YYYY-MM-DDTHH:MM". */
export function mskLocal(daysAhead: number, hour: number): string {
  const msk = new Date(Date.now() + 3 * 3_600_000);
  const d = new Date(Date.UTC(msk.getUTCFullYear(), msk.getUTCMonth(), msk.getUTCDate() + daysAhead, hour));
  return d.toISOString().slice(0, 16);
}

/** Выполнить SQL в тестовой базе (только для имитации хода времени в тестах). */
export function sql(statement: string) {
  execFileSync("psql", [process.env.DATABASE_URL as string, "-v", "ON_ERROR_STOP=1", "-c", statement], { stdio: "pipe" });
}

const ORIGIN = "http://localhost:3100";

/** Одно значение из базы (для тестов прав: id чужих объектов). */
export function sqlValue(query: string): string {
  return execFileSync("psql", [process.env.DATABASE_URL as string, "-v", "ON_ERROR_STOP=1", "-tA", "-c", query], { stdio: "pipe" }).toString().trim();
}
export async function call(page: Page, method: string, url: string, body?: unknown) {
  return page.evaluate(
    async ({ method, url, body }) => {
      const r = await fetch(url, { method, headers: body === undefined ? {} : { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
      return { status: r.status, data: (await r.json().catch(() => ({}))) as Record<string, unknown> };
    },
    { method, url, body },
  );
}

/** Опубликованная баня в Истре (радиус 50 км, окна 9–21, ночная надбавка 1 000 ₽) с допом «Берёзовый веник». */
export async function publishedBath(browser: Browser, title: string, ownerIp = "198.51.100.40", opts: { owner?: { page: Page; ctx: BrowserContext }; type?: string; extra?: boolean } = {}) {
  const ctx = opts.owner?.ctx ?? (await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": ownerIp } }));
  const owner = opts.owner?.page ?? (await ctx.newPage());
  if (!opts.owner) await becomeOwner(owner);
  const type = opts.type ?? "barrel";
  const created = await call(owner, "POST", "/api/owner/baths", { title, type });
  const id = created.data.id as string;
  const steps: [string, unknown][] = [
    ["basics", { title, type, description: "Баня для проверки бронирования", prices: { day1: 10000, day2: 9000, day3plus: 7000 }, hourly: null }],
    ["inside", { year: 2024, capacity: 6, sizeText: "", material: "кедр", weightKg: null, checklist: { main: ["steam_room"] } }],
    ["kit", { kit: [{ item: "brooms", qty: 2 }] }],
    ["rules", { deposit: 10000, cleaningFee: 2000, rules: "" }],
    [
      "delivery",
      {
        selfPickup: false,
        baseAddress: "Истра",
        lat: 55.9167,
        lng: 36.86,
        radiusKm: 50,
        tariff: { baseFee: 0, freeKm: 10, pricePerKm: 45, nightSurcharge: 1000 },
        windows: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, from: 540, to: 1260 })),
      },
    ],
  ];
  for (const [step, data] of steps) expect((await call(owner, "PATCH", `/api/owner/baths/${id}`, { step, data })).status).toBe(200);
  for (const color of ["#15263b", "#c9962f", "#2f5d50"]) {
    const buffer = await sharp({ create: { width: 900, height: 600, channels: 3, background: color } }).jpeg().toBuffer();
    const r = await owner.request.post("/api/media", { headers: { origin: ORIGIN }, multipart: { kind: "bath_photo", bathId: id, file: { name: "p.jpg", mimeType: "image/jpeg", buffer } } });
    expect(r.status()).toBe(201);
  }
  if (opts.extra !== false) expect((await call(owner, "POST", "/api/owner/extras", { category: "brooms", title: "Берёзовый веник", price: 500 })).status).toBe(201);
  expect((await call(owner, "POST", `/api/owner/baths/${id}/submit`)).status).toBe(200);

  const modCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": staffIp() } });
  const mod = await modCtx.newPage();
  await staffWith2FA(mod, "moderator");
  expect((await call(mod, "POST", `/api/admin/moderation/${id}`, { decision: "approve" })).status).toBe(200);
  await modCtx.close();
  return { id, owner, ctx };
}


export const iso = (local: string) => new Date(`${local}:00+03:00`).toISOString();
const jpeg = (color: string) => sharp({ create: { width: 800, height: 600, channels: 3, background: color } }).jpeg().toBuffer();

export async function photoFiles() {
  return [
    { name: "a.jpg", mimeType: "image/jpeg", buffer: await jpeg("#334455") },
    { name: "b.jpg", mimeType: "image/jpeg", buffer: await jpeg("#665544") },
  ];
}

export async function uploadActPhotos(page: Page, actId: string) {
  for (const f of await photoFiles()) {
    const r = await page.request.post("/api/media", { headers: { origin: ORIGIN }, multipart: { kind: "act_photo", actId, file: f } });
    expect(r.status()).toBe(201);
  }
}

export async function newConfirmedOrder(client: Page, owner: Page, bathId: string, day: number) {
  const o = await call(client, "POST", "/api/orders", {
    bathId,
    deliveryAt: iso(mskLocal(day, 12)),
    pickupAt: iso(mskLocal(day + 1, 12)),
    selfPickup: false,
    address: { text: "Истра", lat: 55.9196, lng: 36.8642 },
    extras: [],
  });
  expect(o.status).toBe(201);
  expect((await call(owner, "POST", `/api/orders/${o.data.id as string}/confirm`)).status).toBe(200);
  return o.data.id as string;
}

/** Довести заказ до акта забора, отправленного на подпись (через API). */
export async function toPickupSent(client: Page, owner: Page, clientPhone: string, orderId: string) {
  expect((await call(owner, "POST", `/api/orders/${orderId}/transit`)).status).toBe(200);
  const h = await call(owner, "POST", `/api/orders/${orderId}/acts`, { stage: "handover", checks: { kit: { brooms: true } }, notes: "", decision: null });
  await uploadActPhotos(owner, h.data.id as string);
  expect((await call(owner, "POST", `/api/acts/${h.data.id as string}/request-signature`)).status).toBe(200);
  expect((await call(client, "POST", `/api/acts/${h.data.id as string}/sign`, { code: await lastCode(clientPhone) })).status).toBe(200);
  const r = await call(client, "POST", `/api/orders/${orderId}/acts`, { stage: "return", checks: { condition: "clean" }, notes: "", decision: null });
  await uploadActPhotos(client, r.data.id as string);
  expect((await call(client, "POST", `/api/acts/${r.data.id as string}/submit`)).status).toBe(200);
  const p = await call(owner, "POST", `/api/orders/${orderId}/acts`, { stage: "pickup", checks: {}, notes: "Сколы на двери", decision: "damage" });
  await uploadActPhotos(owner, p.data.id as string);
  expect((await call(owner, "POST", `/api/acts/${p.data.id as string}/request-signature`)).status).toBe(200);
  return p.data.id as string;
}


/** Довести заказ до завершения: подпись акта забора клиентом. */
export async function completeOrder(client: Page, owner: Page, clientPhone: string, orderId: string) {
  const pickupId = await toPickupSent(client, owner, clientPhone, orderId);
  expect((await call(client, "POST", `/api/acts/${pickupId}/sign`, { code: await lastCode(clientPhone) })).status).toBe(200);
}
