import { expect, test } from "@playwright/test";
import { call, iso, login, mskLocal, newConfirmedOrder, publishedBath, randomPhone, sqlValue } from "./helpers";

const ymd = (daysAhead: number) => mskLocal(daysAhead, 12).slice(0, 10).replace(/-/g, "");

test.describe("Синхронизация календарей (iCal)", () => {
  test("экспорт по секретной ссылке без данных клиентов, импорт файла Авито с пересечениями, защита от SSRF, отключение", async ({ browser, request }) => {
    test.setTimeout(180_000);
    const { id: bathId, owner } = await publishedBath(browser, `Баня-календарь ${Date.now()}`, "198.51.100.130");
    const clientCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.131" } });
    const client = await clientCtx.newPage();
    const clientPhone = randomPhone();
    await login(client, clientPhone);
    await expect(client).toHaveURL(/\/account$/);
    await newConfirmedOrder(client, owner, bathId, 15);

    // Экспорт
    await owner.goto("/owner/calendar");
    const card = owner.getByTestId("ical-bath").filter({ hasText: "Баня-календарь" });
    const exportUrl = (await card.getByTestId("ical-export").textContent())!.trim();
    expect(exportUrl).toMatch(new RegExp(`/api/ical/${bathId}/[0-9a-f]{32}\\.ics$`));
    const path = new URL(exportUrl).pathname;
    const feed = await request.get(path);
    expect(feed.status()).toBe(200);
    expect(feed.headers()["content-type"]).toContain("text/calendar");
    const body = await feed.text();
    expect(body).toContain("BEGIN:VCALENDAR");
    expect(body).toContain("Бронь «Царь Гвидон»");
    expect(body).not.toContain(clientPhone);
    expect((await request.get(path.replace(/[0-9a-f]{32}\.ics$/, "0".repeat(32) + ".ics"))).status()).toBe(404);

    // Импорт файла: одно свободное событие и одно поверх брони сайта
    const ics = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "BEGIN:VEVENT",
      "UID:avito-1",
      `DTSTART;VALUE=DATE:${ymd(20)}`,
      `DTEND;VALUE=DATE:${ymd(22)}`,
      "SUMMARY:Бронь Авито",
      "END:VEVENT",
      "BEGIN:VEVENT",
      "UID:avito-2",
      `DTSTART;VALUE=DATE:${ymd(15)}`,
      `DTEND;VALUE=DATE:${ymd(16)}`,
      "SUMMARY:Пересечение",
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");
    await card.getByLabel(/Файл календаря/).setInputFiles({ name: "avito.ics", mimeType: "text/calendar", buffer: Buffer.from(ics) });
    await expect(card.getByTestId("ical-message")).toContainText("Загружено периодов занятости: 1, пересекаются с бронями на сайте: 1");
    expect(sqlValue(`SELECT count(*) FROM calendar_blocks WHERE bath_id = '${bathId}' AND kind = 'external'`)).toBe("1");

    // Даты из внешнего календаря закрыты для брони на сайте
    const busy = await call(client, "POST", "/api/orders", { bathId, deliveryAt: iso(mskLocal(20, 12)), pickupAt: iso(mskLocal(21, 12)), selfPickup: false, address: { text: "Истра", lat: 55.9196, lng: 36.8642 }, extras: [] });
    expect(busy.status).toBe(409);
    // Внешние события не уходят обратно в нашу ленту
    expect(await (await request.get(path)).text()).not.toContain("Из внешнего календаря");

    // Повторная загрузка того же файла не плодит дубли
    await card.getByLabel(/Файл календаря/).setInputFiles({ name: "avito.ics", mimeType: "text/calendar", buffer: Buffer.from(ics) });
    await expect(card.getByTestId("ical-message")).toContainText("Загружено периодов занятости: 1");
    expect(sqlValue(`SELECT count(*) FROM calendar_blocks WHERE bath_id = '${bathId}' AND kind = 'external'`)).toBe("1");

    // Ссылки на внутренние адреса и не-https отклоняются
    for (const url of ["http://example.com/a.ics", "https://127.0.0.1/a.ics", "https://localhost/a.ics", "https://169.254.169.254/latest/meta-data"]) {
      expect((await call(owner, "PUT", `/api/owner/baths/${bathId}/ical`, { url })).status, url).toBe(422);
    }
    // Недоступный адрес — понятная ошибка, без падения
    await card.getByLabel("Ссылка на внешний календарь (.ics)").fill("https://calendar.invalid/basic.ics");
    await card.getByRole("button", { name: "Подключить" }).click();
    await expect(card.getByTestId("ical-message")).toContainText("Не удалось загрузить календарь");

    // Отключение — внешние отметки снимаются
    await card.getByLabel("Ссылка на внешний календарь (.ics)").fill("");
    await card.getByRole("button", { name: "Сохранить" }).click();
    await expect(card.getByTestId("ical-message")).toContainText("отключён");
    expect(sqlValue(`SELECT count(*) FROM calendar_blocks WHERE bath_id = '${bathId}' AND kind = 'external'`)).toBe("0");
  });
});
