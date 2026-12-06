import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";
import { call, lastCode, login, mskLocal, publishedBath, randomPhone, sql, staffWith2FA } from "./helpers";

const ORIGIN = "http://localhost:3100";
const iso = (local: string) => new Date(`${local}:00+03:00`).toISOString();
const jpeg = (color: string) => sharp({ create: { width: 800, height: 600, channels: 3, background: color } }).jpeg().toBuffer();

async function photoFiles() {
  return [
    { name: "a.jpg", mimeType: "image/jpeg", buffer: await jpeg("#334455") },
    { name: "b.jpg", mimeType: "image/jpeg", buffer: await jpeg("#665544") },
  ];
}

async function uploadActPhotos(page: Page, actId: string) {
  for (const f of await photoFiles()) {
    const r = await page.request.post("/api/media", { headers: { origin: ORIGIN }, multipart: { kind: "act_photo", actId, file: f } });
    expect(r.status()).toBe(201);
  }
}

async function newConfirmedOrder(client: Page, owner: Page, bathId: string, day: number) {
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
async function toPickupSent(client: Page, owner: Page, clientPhone: string, orderId: string) {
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

test.describe("Этап 4: аренда с фото-актами и отзыв", () => {
  test("выезд → акт выдачи с подписью кодом → сдача → акт забора → завершение → отзыв и ответ → модерация отзыва", async ({ browser }) => {
    test.setTimeout(240_000);
    const title = `Баня для аренды ${Date.now()}`;
    const { id: bathId, owner, ctx } = await publishedBath(browser, title, "198.51.100.50");
    const clientCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.51" } });
    const client = await clientCtx.newPage();
    const clientPhone = randomPhone();
    await login(client, clientPhone);
    await expect(client).toHaveURL(/\/account$/);
    const orderId = await newConfirmedOrder(client, owner, bathId, 5);

    // Владелец: выезд и акт выдачи
    await owner.goto(`/owner/orders/${orderId}`);
    await owner.getByRole("button", { name: "Выехал к клиенту" }).click();
    await expect(owner.getByTestId("order-status")).toHaveText("В пути");
    const handover = owner.getByTestId("act-form-handover");
    await expect(handover.getByLabel("Веники")).toBeChecked();
    await handover.getByLabel("Замечания").fill("Царапина на правой стенке");
    // Без фото на подпись не отправить
    await handover.getByRole("button", { name: "Отправить клиенту на подпись" }).click();
    await expect(owner.getByTestId("acts")).toContainText("минимум 2 фото");
    await handover.locator('input[type="file"]').setInputFiles(await photoFiles());
    await expect(owner.getByTestId("act-photos-handover").locator("img")).toHaveCount(2, { timeout: 20_000 });
    await handover.getByRole("button", { name: "Отправить клиенту на подпись" }).click();
    await expect(owner.getByTestId("act-handover").getByTestId("act-status")).toHaveText("ждёт подписи клиента");

    // Клиент: проверяет фото и подписывает кодом
    await client.goto(`/account/orders/${orderId}`);
    const card = client.getByTestId("act-handover");
    await expect(card.locator("img")).toHaveCount(2);
    await expect(card).toContainText("Царапина на правой стенке");
    await card.getByLabel("Код подписи").fill("000000");
    await card.getByRole("button", { name: "Подписать акт" }).click();
    await expect(client.getByTestId("act-error")).toContainText("Неверный код");
    await card.getByLabel("Код подписи").fill(await lastCode(clientPhone));
    await card.getByRole("button", { name: "Подписать акт" }).click();
    await expect(client.getByTestId("order-status")).toHaveText("У клиента");
    await expect(client.getByTestId("act-handover").getByTestId("act-status")).toHaveText("подписан");

    // Клиент сдаёт баню
    const ret = client.getByTestId("act-form-return");
    await ret.getByLabel("Нужна уборка").check();
    await ret.locator('input[type="file"]').setInputFiles(await photoFiles());
    await expect(client.getByTestId("act-photos-return").locator("img")).toHaveCount(2, { timeout: 20_000 });
    await ret.getByRole("button", { name: "Сдать баню" }).click();
    await expect(client.getByTestId("order-status")).toHaveText("На заборе");

    // Владелец: акт забора с решением
    await owner.reload();
    await expect(owner.getByTestId("act-return")).toContainText("Нужна уборка");
    const pickup = owner.getByTestId("act-form-pickup");
    await pickup.getByLabel("Решение по залогу").selectOption("cleaning");
    await pickup.locator('input[type="file"]').setInputFiles(await photoFiles());
    await expect(owner.getByTestId("act-photos-pickup").locator("img")).toHaveCount(2, { timeout: 20_000 });
    await pickup.getByRole("button", { name: "Отправить клиенту на подпись" }).click();
    await expect(owner.getByTestId("act-pickup").getByTestId("act-status")).toHaveText("ждёт подписи клиента");

    // Клиент подписывает забор → заказ завершён
    await client.reload();
    await expect(client.getByTestId("act-pickup")).toContainText("Удержать за уборку");
    await client.getByTestId("act-pickup").getByLabel("Код подписи").fill(await lastCode(clientPhone));
    await client.getByTestId("act-pickup").getByRole("button", { name: "Подписать акт" }).click();
    await expect(client.getByTestId("order-status")).toHaveText("Завершён");

    // Подписанный акт изменить нельзя
    const relock = await call(owner, "POST", `/api/orders/${orderId}/acts`, { stage: "pickup", checks: {}, notes: "подмена", decision: "agree" });
    expect(relock.status).toBe(403);

    // Отзыв: контакты скрываются
    const form = client.getByTestId("review-form");
    await form.getByRole("radio", { name: "4 из 5" }).click();
    await form.getByLabel("Отзыв").fill("Отличная баня! Пишите мне 89123456714");
    await form.getByRole("button", { name: "Оставить отзыв" }).click();
    await expect(client.getByTestId("my-review")).toContainText("★★★★");
    await expect(client.getByTestId("my-review")).toContainText("[контакт скрыт]");
    expect((await call(client, "POST", `/api/orders/${orderId}/review`, { rating: 5, text: "ещё раз" })).status).toBe(409);

    // Рейтинг и отзыв в карточке бани
    await client.goto(`/baths/${bathId}`);
    await expect(client.getByTestId("bath-rating")).toContainText("4.0 · 1 отзыв");
    await expect(client.getByTestId("reviews")).toContainText("Отличная баня!");

    // Ответ владельца
    await owner.goto("/owner/reviews");
    await owner.getByLabel("Ответ на отзыв").fill("Спасибо, ждём снова!");
    await owner.getByRole("button", { name: "Ответить" }).click();
    await expect(owner.getByTestId("owner-reviews")).toContainText("Ваш ответ: Спасибо, ждём снова!");
    await client.reload();
    await expect(client.getByTestId("reviews")).toContainText("Владелец: Спасибо, ждём снова!");

    // Модератор скрывает отзыв
    const modCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "127.0.0.1" } });
    const mod = await modCtx.newPage();
    await staffWith2FA(mod, "moderator");
    await mod.getByRole("link", { name: "Отзывы" }).click();
    await mod.getByTestId("admin-reviews").locator("li", { hasText: "Отличная баня!" }).getByRole("button", { name: "Скрыть" }).click();
    await expect(mod.getByTestId("admin-reviews").locator("li", { hasText: "Отличная баня!" }).getByRole("button", { name: "Вернуть" })).toBeVisible();
    await client.reload();
    await expect(client.getByTestId("reviews")).toHaveCount(0);

    // Админка заказов видит завершённый заказ
    await mod.getByRole("link", { name: "Заказы" }).click();
    await expect(mod.getByTestId("admin-orders")).toContainText(title);

    await modCtx.close();
    await clientCtx.close();
    await ctx.close();
  });

  test("спор по акту забора и автоприём через 24 часа", async ({ browser }) => {
    test.setTimeout(180_000);
    const title = `Баня для спора ${Date.now()}`;
    const { id: bathId, owner, ctx } = await publishedBath(browser, title, "198.51.100.52");
    const clientCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.53" } });
    const client = await clientCtx.newPage();
    const clientPhone = randomPhone();
    await login(client, clientPhone);
    await expect(client).toHaveURL(/\/account$/);

    // Спор
    const o1 = await newConfirmedOrder(client, owner, bathId, 5);
    await toPickupSent(client, owner, clientPhone, o1);
    await client.goto(`/account/orders/${o1}`);
    const card = client.getByTestId("act-pickup");
    await card.getByRole("button", { name: "Не согласен" }).click();
    await card.getByLabel("Что не так").fill("Сколы были до аренды, есть на фото выдачи");
    await card.getByRole("button", { name: "Оспорить акт" }).click();
    await expect(client.getByTestId("act-pickup").getByTestId("act-status")).toHaveText("оспорен");
    await expect(client.getByTestId("order-status")).toHaveText("На заборе");

    const modCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "127.0.0.1" } });
    const mod = await modCtx.newPage();
    await staffWith2FA(mod, "support");
    await mod.getByRole("link", { name: "Споры" }).click();
    const dispute = mod.getByTestId("disputes").locator("li", { hasText: title });
    await expect(dispute).toContainText("Сколы были до аренды");
    await expect(dispute.locator("img")).toHaveCount(6);
    await modCtx.close();

    // Автоприём: клиент молчит 24 часа
    const o2 = await newConfirmedOrder(client, owner, bathId, 8);
    const actId = await toPickupSent(client, owner, clientPhone, o2);
    sql(`UPDATE acts SET code_sent_at = now() - interval '25 hours' WHERE id = '${actId}'`);
    await client.goto(`/account/orders/${o2}`);
    await expect(client.getByTestId("order-status")).toHaveText("Завершён");
    await expect(client.getByTestId("act-pickup").getByTestId("act-status")).toHaveText("принят автоматически");

    await clientCtx.close();
    await ctx.close();
  });
});

test.describe("Этап 4: юридические страницы, SEO, cookies", () => {
  test("юр. документы, страница города, robots и sitemap, баннер cookies", async ({ page, request }) => {
    await page.goto("/");
    await expect(page.getByTestId("cookie-banner")).toBeVisible();
    await page.getByRole("button", { name: "Только необходимые" }).click();
    await expect(page.getByTestId("cookie-banner")).toHaveCount(0);
    await page.reload();
    await expect(page.getByTestId("cookie-banner")).toHaveCount(0);
    // Без номера счётчика и без согласия Метрика не загружается
    expect(await page.locator('script[src*="mc.yandex"]').count()).toBe(0);

    await page.getByRole("link", { name: "Политика обработки персональных данных" }).click();
    await expect(page.getByRole("heading", { name: "Политика обработки персональных данных" })).toBeVisible();
    await expect(page.getByTestId("legal-draft")).toBeVisible();
    for (const slug of ["terms", "offer-client", "offer-owner", "cookies"]) {
      expect((await request.get(`/legal/${slug}`)).status(), slug).toBe(200);
    }
    expect((await request.get("/legal/unknown")).status()).toBe(404);

    await page.goto("/arenda-bani");
    await page.getByRole("link", { name: "Истра" }).click();
    await expect(page).toHaveURL(/\/arenda-bani\/istra$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Аренда мобильной бани в Истре");
    await expect(page).toHaveTitle(/Аренда мобильной бани в Истре с доставкой/);
    expect((await request.get("/arenda-bani/atlantida")).status()).toBe(404);

    const robots = await (await request.get("/robots.txt")).text();
    expect(robots).toContain("Disallow: /"); // до запуска сайт закрыт для поисковиков
    const sitemap = await (await request.get("/sitemap.xml")).text();
    expect(sitemap).toContain("/arenda-bani/istra");
    expect(sitemap).toContain("/legal/privacy");
  });
});
