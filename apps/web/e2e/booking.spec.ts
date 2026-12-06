import { expect, test, type Browser, type Page } from "@playwright/test";
import sharp from "sharp";
import { becomeOwner, login, loginHere, mskLocal, randomPhone, sql, staffWith2FA } from "./helpers";

const ORIGIN = "http://localhost:3100";

async function call(page: Page, method: string, url: string, body?: unknown) {
  return page.evaluate(
    async ({ method, url, body }) => {
      const r = await fetch(url, { method, headers: body === undefined ? {} : { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
      return { status: r.status, data: (await r.json().catch(() => ({}))) as Record<string, unknown> };
    },
    { method, url, body },
  );
}

/** Опубликованная баня в Истре (радиус 50 км, окна 9–21, ночная надбавка 1 000 ₽) с допом «Берёзовый веник». */
async function publishedBath(browser: Browser, title: string) {
  const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.40" } });
  const owner = await ctx.newPage();
  await becomeOwner(owner);
  const created = await call(owner, "POST", "/api/owner/baths", { title, type: "barrel" });
  const id = created.data.id as string;
  const steps: [string, unknown][] = [
    ["basics", { title, type: "barrel", description: "Баня для проверки бронирования", prices: { day1: 10000, day2: 9000, day3plus: 7000 }, hourly: null }],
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
  expect((await call(owner, "POST", "/api/owner/extras", { category: "brooms", title: "Берёзовый веник", price: 500 })).status).toBe(201);
  expect((await call(owner, "POST", `/api/owner/baths/${id}/submit`)).status).toBe(200);

  const modCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "127.0.0.1" } });
  const mod = await modCtx.newPage();
  await staffWith2FA(mod, "moderator");
  expect((await call(mod, "POST", `/api/admin/moderation/${id}`, { decision: "approve" })).status).toBe(200);
  await modCtx.close();
  return { id, owner, ctx };
}

test.describe("Этап 3: клиент находит и бронирует баню, владелец подтверждает", () => {
  test("поиск → карточка с допом → вход внутри брони → заявка → подтверждение владельцем → чат", async ({ browser }) => {
    test.setTimeout(180_000);
    const title = `Баня для приёмки ${Date.now()}`;
    const { id, owner, ctx } = await publishedBath(browser, title);

    const clientCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.41" } });
    const client = await clientCtx.newPage();
    await client.goto("/");
    await client.getByLabel("Куда привезти").fill("Звени");
    await client.getByRole("option").getByRole("button", { name: /Звенигород/ }).click();
    await client.getByLabel("Доставка").fill(mskLocal(5, 12));
    await client.getByLabel("Забор").fill(mskLocal(6, 12));
    await client.getByRole("button", { name: "Найти баню" }).click();

    await expect(client).toHaveURL(/\/search\?/);
    const card = client.getByTestId("results").locator("li", { hasText: title });
    await expect(card).toBeVisible();
    // 1 сутки 10 000 ₽ + доставка и забор по тарифу
    await expect(card).toContainText(/1 сут\. — 10\s000\s₽/);
    await card.getByRole("link", { name: "Подробнее" }).click();

    await expect(client.getByRole("heading", { name: title })).toBeVisible();
    await expect(client.getByTestId("bath-photos").locator("img")).toHaveCount(3);
    const before = await client.getByTestId("offer-total").textContent();
    await client.getByRole("button", { name: "Добавить Берёзовый веник" }).click();
    await client.getByRole("button", { name: "Добавить Берёзовый веник" }).click();
    await expect(client.getByTestId("qty-Берёзовый веник")).toHaveText("2");
    await expect(client.getByTestId("offer-total")).not.toHaveText(before ?? "");
    await client.getByRole("link", { name: "Заказать" }).click();

    // Регистрация внутри брони
    await expect(client).toHaveURL(/\/login\?next=/);
    await loginHere(client, randomPhone());
    await expect(client).toHaveURL(/\/checkout\?/);
    await expect(client.getByTestId("checkout-lines")).toContainText("Берёзовый веник × 2");
    await expect(client.getByTestId("cancellation-scale")).toContainText("отмена бесплатно");
    await client.getByLabel("Пожелания владельцу").fill("Позвоните у ворот");
    await client.getByRole("button", { name: "Отправить заявку" }).click();

    await expect(client).toHaveURL(/\/account\/orders\/[0-9a-f-]{36}$/);
    await expect(client.getByTestId("order-status")).toHaveText("Ждёт подтверждения");
    await expect(client.getByTestId("countdown")).toContainText(/осталось 0?\d:\d\d/);
    const orderUrl = client.url();

    // Контакты в чате до открытия телефонов скрываются
    await client.getByLabel("Сообщение").fill("Мой номер 8 912 345 67 14, звоните");
    await client.getByRole("button", { name: "Отправить" }).click();
    await expect(client.getByTestId("chat-note")).toContainText("Контакты скрыты");
    await expect(client.getByTestId("chat-messages")).toContainText("[контакт скрыт]");
    await expect(client.getByTestId("chat-messages")).not.toContainText("912 345");

    // Владелец видит заявку с таймером и подтверждает
    await owner.goto("/owner/orders");
    const fresh = owner.getByTestId("new-orders").locator("li", { hasText: title });
    await expect(fresh).toBeVisible();
    await expect(fresh.getByTestId("countdown")).toBeVisible();
    await fresh.getByRole("link").click();
    await expect(owner.getByTestId("order-lines")).toContainText("Берёзовый веник × 2");
    await expect(owner.getByTestId("chat-messages")).toContainText("[контакт скрыт]");
    await expect(owner.getByTestId("counterpart")).toContainText("•");
    await owner.getByRole("button", { name: "Принять" }).click();
    await expect(owner.getByTestId("order-status")).toHaveText("Подтверждён");

    await client.goto(orderUrl);
    await expect(client.getByTestId("order-status")).toHaveText("Подтверждён");
    await expect(client.getByTestId("chat-messages")).toContainText("Владелец подтвердил заявку");
    await expect(client.getByTestId("counterpart")).toContainText("телефон откроется за 3 ч");

    // Даты заняты: баня пропала из выдачи на эти даты, повторная бронь — 409
    await client.goto(`/search?addr=x&lat=55.7299&lng=36.8553&from=${mskLocal(5, 12)}&to=${mskLocal(6, 12)}`);
    await expect(client.getByText(title)).toHaveCount(0);
    const otherCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.42" } });
    const other = await otherCtx.newPage();
    await login(other, randomPhone());
    await expect(other).toHaveURL(/\/account$/);
    const dt = (local: string) => new Date(`${local}:00+03:00`).toISOString();
    const dup = await call(other, "POST", "/api/orders", {
      bathId: id,
      deliveryAt: dt(mskLocal(5, 15)),
      pickupAt: dt(mskLocal(6, 15)),
      selfPickup: false,
      address: { text: "Звенигород", lat: 55.7299, lng: 36.8553 },
      extras: [],
    });
    expect(dup.status).toBe(409);
    expect(dup.data.error).toBe("dates_taken");

    // Чужой заказ недоступен
    const orderId = orderUrl.split("/").pop() as string;
    expect((await call(other, "GET", `/api/orders/${orderId}`)).status).toBe(404);
    expect((await call(other, "POST", `/api/orders/${orderId}/messages`, { text: "привет" })).status).toBe(404);
    expect((await call(other, "POST", `/api/orders/${orderId}/cancel`, {})).status).toBe(404);
    expect((await call(other, "POST", `/api/orders/${orderId}/confirm`)).status).toBe(403);

    // Сумму считает сервер: подмена цены в запросе невозможна (лишнее поле отвергается)
    const forged = await call(other, "POST", "/api/orders", {
      bathId: id,
      deliveryAt: dt(mskLocal(9, 12)),
      pickupAt: dt(mskLocal(10, 12)),
      selfPickup: false,
      address: { text: "Звенигород", lat: 55.7299, lng: 36.8553 },
      extras: [],
      orderTotal: 1,
    });
    expect(forged.status).toBe(422);

    // Свою баню забронировать нельзя
    const own = await call(owner, "POST", "/api/orders", {
      bathId: id,
      deliveryAt: dt(mskLocal(12, 12)),
      pickupAt: dt(mskLocal(13, 12)),
      selfPickup: false,
      address: { text: "Звенигород", lat: 55.7299, lng: 36.8553 },
      extras: [],
    });
    expect(own.status).toBe(403);

    await otherCtx.close();
    await clientCtx.close();
    await ctx.close();
  });

  test("10 минут без ответа: заявка сорвана, даты освобождены; отмена клиентом", async ({ browser }) => {
    test.setTimeout(120_000);
    const title = `Баня для таймера ${Date.now()}`;
    const { id, ctx } = await publishedBath(browser, title);

    const clientCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.43" } });
    const client = await clientCtx.newPage();
    await login(client, randomPhone());
    await expect(client).toHaveURL(/\/account$/);
    const dt = (local: string) => new Date(`${local}:00+03:00`).toISOString();
    const body = (d: number) => ({
      bathId: id,
      deliveryAt: dt(mskLocal(d, 12)),
      pickupAt: dt(mskLocal(d + 1, 12)),
      selfPickup: false,
      address: { text: "Истра", lat: 55.9196, lng: 36.8642 },
      extras: [],
    });

    const first = await call(client, "POST", "/api/orders", body(7));
    expect(first.status).toBe(201);
    // Имитируем, что 10 минут прошли
    sql(`UPDATE orders SET confirm_by = now() - interval '1 minute' WHERE id = '${first.data.id as string}'`);
    await client.goto(`/account/orders/${first.data.id as string}`);
    await expect(client.getByTestId("order-status")).toHaveText("Владелец не ответил");
    // Даты свободны — можно забронировать снова
    const again = await call(client, "POST", "/api/orders", body(7));
    expect(again.status).toBe(201);

    // Отмена до подтверждения — бесплатно
    await client.goto(`/account/orders/${again.data.id as string}`);
    await client.getByRole("button", { name: "Отменить заказ" }).click();
    await client.getByRole("button", { name: "Да, отменить" }).click();
    await expect(client.getByTestId("order-status")).toHaveText("Отменён");

    // Поиск: время меньше чем через 3 часа — понятная ошибка
    await client.goto(`/search?addr=x&lat=55.9196&lng=36.8642&from=${mskLocal(0, 0)}&to=${mskLocal(1, 0)}`);
    await expect(client.getByText("не раньше чем через 3 часа")).toBeVisible();

    await clientCtx.close();
    await ctx.close();
  });
});
