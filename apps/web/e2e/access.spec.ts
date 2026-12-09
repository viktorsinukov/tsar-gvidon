import { expect, test, type Browser, type Page } from "@playwright/test";
import sharp from "sharp";
import { becomeOwner, call, login, newConfirmedOrder, publishedBath, randomPhone, sqlValue } from "./helpers";

/**
 * Проверка прав на каждый объект (защита от IDOR, ТЗ 15): чужой владелец, чужой клиент и гость
 * пытаются прочитать или изменить заказ, акт, баню, доп, отметку календаря, фото и служебные разделы.
 * Ожидание — отказ (401/403/404) и неизменные данные. 404 предпочтительнее: не раскрываем, что объект есть.
 */
const DENIED = [401, 403, 404];
const ORIGIN = "http://localhost:3100";

async function newPage(browser: Browser, ip: string) {
  const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": ip } });
  return ctx.newPage();
}

async function photo(): Promise<{ name: string; mimeType: string; buffer: Buffer }> {
  return { name: "p.jpg", mimeType: "image/jpeg", buffer: await sharp({ create: { width: 900, height: 600, channels: 3, background: "#777777" } }).jpeg().toBuffer() };
}

test.describe("Права доступа: чужие объекты недоступны", () => {
  test("чужой владелец, чужой клиент и гость получают отказ по каждой точке API", async ({ browser }) => {
    test.setTimeout(240_000);
    const { id: bathId, owner } = await publishedBath(browser, `Баня-права ${Date.now()}`, "198.51.100.100");
    const client = await newPage(browser, "198.51.100.101");
    await login(client, randomPhone());
    await expect(client).toHaveURL(/\/account$/);
    const orderId = await newConfirmedOrder(client, owner, bathId, 11);

    // Объекты владельца A: акт выдачи с фото, отметка календаря, доп, фото бани
    const act = await call(owner, "POST", `/api/orders/${orderId}/acts`, { stage: "handover", checks: { kit: { brooms: true } }, notes: "", decision: null });
    expect(act.status).toBe(200);
    const actId = act.data.id as string;
    const actPhoto = await owner.request.post("/api/media", { headers: { origin: ORIGIN }, multipart: { kind: "act_photo", actId, file: await photo() } });
    expect(actPhoto.status()).toBe(201);
    const actPhotoId = ((await actPhoto.json()) as { id: string }).id;
    const block = await call(owner, "POST", "/api/owner/calendar", { bathId, kind: "closed", from: "2027-03-01", to: "2027-03-02", note: "ремонт" });
    expect(block.status).toBe(201);
    const blockId = sqlValue(`SELECT id FROM calendar_blocks WHERE bath_id = '${bathId}' AND kind = 'closed' LIMIT 1`);
    const ownerA = sqlValue(`SELECT owner_id FROM baths WHERE id = '${bathId}'`);
    const extraId = sqlValue(`SELECT id FROM owner_extras WHERE owner_id = '${ownerA}' LIMIT 1`);
    const bathPhotoId = sqlValue(`SELECT id FROM media_files WHERE bath_id = '${bathId}' AND kind = 'bath_photo' LIMIT 1`);
    expect(blockId && extraId && bathPhotoId).toBeTruthy();
    const snapshot = () => ({
      order: sqlValue(`SELECT status FROM orders WHERE id = '${orderId}'`),
      trips: sqlValue(`SELECT count(*) FROM trips WHERE order_id = '${orderId}'`),
      bath: sqlValue(`SELECT concat_ws('|', status, deposit, cleaning_fee, title) FROM baths WHERE id = '${bathId}'`),
      extra: sqlValue(`SELECT concat_ws('|', price, active) FROM owner_extras WHERE id = '${extraId}'`),
      blocks: sqlValue(`SELECT count(*) FROM calendar_blocks WHERE bath_id = '${bathId}'`),
      photo: sqlValue(`SELECT status FROM media_files WHERE id = '${bathPhotoId}'`),
      actPhotos: sqlValue(`SELECT count(*) FROM media_files WHERE act_id = '${actId}' AND status = 'ready'`),
      bathPhotos: sqlValue(`SELECT count(*) FROM media_files WHERE bath_id = '${bathId}' AND status = 'ready'`),
      acts: sqlValue(`SELECT string_agg(concat_ws(':', stage, status), ',' ORDER BY stage) FROM acts WHERE order_id = '${orderId}'`),
      messages: sqlValue(`SELECT count(*) FROM chat_messages m JOIN chat_threads t ON t.id = m.thread_id WHERE t.order_id = '${orderId}'`),
      boosts: sqlValue(`SELECT count(*) FROM bath_boosts WHERE bath_id = '${bathId}'`),
    });
    const before = snapshot();

    // Чужие: владелец B, клиент D, гость
    const ownerB = await newPage(browser, "198.51.100.102");
    await becomeOwner(ownerB);
    const strangerClient = await newPage(browser, "198.51.100.103");
    await login(strangerClient, randomPhone());
    await expect(strangerClient).toHaveURL(/\/account$/);
    const guest = await newPage(browser, "198.51.100.104");
    await guest.goto("/");

    const attempts: [string, string, unknown?][] = [
      ["GET", `/api/orders/${orderId}`],
      ["GET", `/api/orders/${orderId}/messages`],
      ["POST", `/api/orders/${orderId}/messages`, { text: "привет" }],
      ["GET", `/api/orders/${orderId}/acts`],
      ["POST", `/api/orders/${orderId}/acts`, { stage: "return", checks: { condition: "clean" }, notes: "", decision: null }],
      ["POST", `/api/orders/${orderId}/cancel`, { reason: "" }],
      ["POST", `/api/orders/${orderId}/confirm`],
      ["POST", `/api/orders/${orderId}/reject`, { reason: "чужой отказ" }],
      ["POST", `/api/orders/${orderId}/transit`],
      ["POST", `/api/orders/${orderId}/withdraw`, { reason: "чужой отказ" }],
      ["POST", `/api/orders/${orderId}/logistics`, { leg: "delivery", mode: "portal" }],
      ["POST", `/api/orders/${orderId}/no-delivery`],
      ["POST", `/api/orders/${orderId}/replace`, { bathId }],
      ["POST", `/api/orders/${orderId}/review`, { rating: 1, text: "" }],
      ["POST", `/api/acts/${actId}/request-signature`],
      ["POST", `/api/acts/${actId}/sign`, { code: "123456" }],
      ["POST", `/api/acts/${actId}/submit`],
      ["POST", `/api/acts/${actId}/dispute`, { reason: "чужой спор" }],
      ["GET", `/api/media/${actPhotoId}`],
      ["DELETE", `/api/media/${actPhotoId}`],
      ["DELETE", `/api/media/${bathPhotoId}`],
      ["GET", `/api/owner/baths/${bathId}`],
      ["PATCH", `/api/owner/baths/${bathId}`, { step: "rules", data: { deposit: 1, cleaningFee: 0, rules: "взлом" } }],
      ["POST", `/api/owner/baths/${bathId}/submit`],
      ["POST", "/api/owner/boost", { bathId }],
      ["POST", "/api/owner/calendar", { bathId, kind: "closed", from: "2027-04-01", to: "2027-04-02", note: "" }],
      ["DELETE", `/api/owner/calendar/${blockId}`],
      ["PATCH", `/api/owner/extras/${extraId}`, { price: 1 }],
      ["DELETE", `/api/owner/extras/${extraId}`],
      ["POST", `/api/trips/${orderId}/take`],
      ["POST", `/api/trips/${orderId}/withdraw`],
      ["POST", `/api/offers/${orderId}`, { accept: true }],
      ["POST", `/api/admin/moderation/${bathId}`, { decision: "approve" }],
      ["POST", `/api/admin/reviews/${orderId}`, { decision: "hide", note: "чужое решение" }],
      ["GET", "/api/admin/payouts/csv"],
      ["GET", "/api/admin/payouts/bank?period=0"],
      ["POST", "/api/admin/payouts"],
      ["GET", "/api/cron/sweep"],
    ];

    const failures: string[] = [];
    for (const [who, page] of [
      ["владелец B", ownerB],
      ["клиент D", strangerClient],
      ["гость", guest],
    ] as [string, Page][]) {
      for (const [method, url, body] of attempts) {
        const r = await call(page, method, url, body);
        if (!DENIED.includes(r.status)) failures.push(`${who}: ${method} ${url} → ${r.status}`);
      }
      // Загрузка фото в чужую баню и в чужой акт
      const uploads: [string, Record<string, string | Awaited<ReturnType<typeof photo>>>][] = [
        ["bath_photo", { kind: "bath_photo", bathId, file: await photo() }],
        ["act_photo", { kind: "act_photo", actId, file: await photo() }],
      ];
      for (const [kind, multipart] of uploads) {
        const r = await page.request.post("/api/media", { headers: { origin: ORIGIN }, multipart });
        if (!DENIED.includes(r.status())) failures.push(`${who}: POST /api/media (${kind}) → ${r.status()}`);
      }
    }
    expect(failures).toEqual([]);

    // Данные не изменились
    expect(snapshot()).toEqual(before);
    expect(before.order).toBe("confirmed");

    // Свои — доступны (контроль, что тест проверяет права, а не сломанные маршруты)
    expect((await call(client, "GET", `/api/orders/${orderId}`)).status).toBe(200);
    expect((await call(owner, "GET", `/api/orders/${orderId}/acts`)).status).toBe(200);
    expect((await owner.request.get(`/api/media/${actPhotoId}`)).status()).toBe(200);
    expect((await client.request.get(`/api/media/${actPhotoId}`)).status()).toBe(200);
  });

  test("служебные страницы закрыты для обычных пользователей и гостей", async ({ browser }) => {
    const user = await newPage(browser, "198.51.100.105");
    await login(user, randomPhone());
    await expect(user).toHaveURL(/\/account$/);
    for (const path of ["/admin", "/admin/moderation", "/admin/drivers", "/admin/payouts", "/admin/audit"]) {
      const r = await user.goto(path);
      expect(r?.status(), path).toBe(404);
    }
    // Кабинеты ролей без роли — переадресация на подключение, а не чужие данные
    await user.goto("/owner");
    await expect(user).not.toHaveURL(/\/owner$/);
    await user.goto("/driver");
    await expect(user).toHaveURL(/\/become-driver$/);
    const guest = await newPage(browser, "198.51.100.106");
    await guest.goto("/account/orders");
    await expect(guest).toHaveURL(/\/login/);
  });
});
