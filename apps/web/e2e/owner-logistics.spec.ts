import { expect, test } from "@playwright/test";
import { login, newConfirmedOrder, publishedBath, randomPhone, sqlValue } from "./helpers";

test.describe("Заявки, лист сборки и доставки (прототипы 5.3 и 5.4)", () => {
  test("свои водители, тариф и зона, лист сборки, кто везёт: сам, свой водитель, водитель портала", async ({ browser }) => {
    test.setTimeout(200_000);
    const title = `Баня-логистика ${Date.now()}`;
    const { id: bathId, owner, ctx: ownerCtx } = await publishedBath(browser, title, "198.51.100.230");

    // Доставки и маршруты: свой водитель
    await owner.goto("/owner/delivery");
    await owner.getByRole("button", { name: "+ Добавить своего водителя" }).click();
    await owner.getByLabel("ИМЯ ВОДИТЕЛЯ").fill("Сергей Иванов");
    await owner.getByLabel("ТЕЛЕФОН ВОДИТЕЛЯ").fill("+7 916 123-45-21");
    await owner.getByRole("button", { name: "Сохранить водителя" }).click();
    const driver = owner.getByTestId("own-driver").filter({ hasText: "Сергей Иванов" });
    await expect(driver).toContainText("+7 9•• •••-••-21");
    await driver.getByRole("button", { name: /На линии/ }).click();
    await expect(driver).toContainText("выходной");
    await driver.getByRole("button", { name: /Выходной/ }).click();
    await expect(driver).toContainText("на линии");
    // Второй водитель — добавить и удалить
    await owner.getByRole("button", { name: "+ Добавить своего водителя" }).click();
    await owner.getByLabel("ИМЯ ВОДИТЕЛЯ").fill("Пётр");
    await owner.getByLabel("ТЕЛЕФОН ВОДИТЕЛЯ").fill("89261234508");
    await owner.getByRole("button", { name: "Сохранить водителя" }).click();
    await owner.getByRole("button", { name: "Удалить водителя: Пётр" }).click();
    await expect(owner.getByTestId("own-driver")).toHaveCount(1);
    await owner.getByRole("tab", { name: "Наёмные водители" }).click();
    await expect(owner.getByTestId("drivers-block")).toContainText("Водителей портала пока не искали");

    // Тариф: 100 ₽/км, 10 км бесплатно, чан −50 %, зона 50 км
    const tariff = owner.getByTestId("tariff-block");
    await tariff.getByRole("button", { name: "Цена за км больше" }).click();
    await tariff.getByRole("button", { name: "Цена за км меньше" }).click();
    await tariff.getByRole("button", { name: "Бесплатных км больше" }).click();
    await tariff.getByRole("button", { name: "Бесплатных км меньше" }).click();
    await tariff.getByRole("radio", { name: "−50 %" }).click();
    await tariff.getByRole("radio", { name: "21 км" }).click();
    await expect(tariff.getByTestId("calc")).toContainText("+ чан тем же рейсом");
    await tariff.getByRole("radio", { name: "50 км" }).click();
    await tariff.getByRole("radio", { name: "✎ Своя зона" }).click();
    await tariff.getByLabel("РАДИУС СВОЕЙ ЗОНЫ, КМ").fill("45");
    await tariff.getByRole("button", { name: "другой адрес (к дому)" }).click();
    await tariff.getByLabel("Адрес возврата").fill("Истра, ул. Садовая, 1");
    await tariff.getByRole("button", { name: "на стоянку" }).click();
    await tariff.getByRole("button", { name: "Сохранить тариф и зону" }).click();
    await expect(owner.getByTestId("tariff-message")).toContainText("Сохранено для всех бань");
    expect(sqlValue(`SELECT zone_radius_km FROM baths WHERE id = '${bathId}'`)).toBe("45");
    expect(sqlValue(`SELECT tub_discount_pct FROM partner_profiles WHERE user_id = (SELECT owner_id FROM baths WHERE id = '${bathId}')`)).toBe("50");

    // Заказ клиента, подтверждён
    const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.231" } });
    const client = await ctx.newPage();
    await login(client, randomPhone());
    await expect(client).toHaveURL(/\/account$/);
    const orderId = await newConfirmedOrder(client, owner, bathId, 4);
    const number = sqlValue(`SELECT number FROM orders WHERE id = '${orderId}'`);

    // Заявки: строка, лист сборки, отметки
    await owner.goto("/owner/orders?f=confirmed");
    const row = owner.getByTestId("order-row").filter({ hasText: title });
    await expect(row).toContainText("подтверждена");
    const panel = owner.getByTestId(`packing-${number}`);
    if (!(await panel.isVisible())) await row.getByRole("button", { name: `Раскрыть заказ ${number}` }).click();
    await expect(panel).toContainText("КОМПЛЕКТ БАНИ");
    await expect(panel).toContainText("ПЕРЕД ВЫЕЗДОМ");
    await panel.getByRole("checkbox", { name: /Огнетушитель/ }).check();
    await expect(panel.getByTestId("packing-count")).toContainText("1 из");
    await panel.getByRole("button", { name: "Отметить всё" }).click();
    // Отметка «готово» сохраняется на сервере — дожидаемся ответа, прежде чем перезагрузить страницу
    const saved = owner.waitForResponse((r) => r.url().includes("/packing") && r.request().method() === "PATCH" && (r.request().postData() ?? "").includes('"ready":true'));
    await panel.getByRole("button", { name: "Всё собрано — отметить готовым" }).click();
    await expect(panel.getByTestId("packing-ready")).toHaveText("✓ Собрано — готово к отправке");
    expect((await saved).ok()).toBe(true);
    await owner.reload();
    await expect(owner.getByTestId(`packing-${number}`).getByTestId("packing-ready")).toHaveText("✓ Собрано — готово к отправке");

    // Кто везёт: свой водитель на доставку, водитель портала на забор, затем снова сам
    const p2 = owner.getByTestId(`packing-${number}`);
    await p2.getByLabel(`Кто везёт: заказ ${number}`).selectOption({ label: "Везёт: Сергей Иванов" });
    await expect.poll(() => sqlValue(`SELECT delivery_by = (SELECT id::text FROM owner_drivers WHERE name = 'Сергей Иванов' AND owner_id = (SELECT owner_id FROM baths WHERE id = '${bathId}')) FROM order_packing WHERE order_id = '${orderId}'`)).toBe("t");
    await p2.getByLabel(`Кто забирает: заказ ${number}`).selectOption("portal");
    await expect(owner.getByTestId(`packing-${number}`).getByTestId("portal-status")).toHaveText("Ищем водителя…");
    expect(sqlValue(`SELECT status FROM trips WHERE order_id = '${orderId}' AND leg = 'pickup'`)).toBe("searching");
    await owner.getByTestId(`packing-${number}`).getByLabel(`Кто забирает: заказ ${number}`).selectOption("self");
    await expect(owner.getByTestId(`packing-${number}`).getByTestId("portal-status")).toHaveCount(0);
    expect(sqlValue(`SELECT status FROM trips WHERE order_id = '${orderId}' AND leg = 'pickup'`)).toBe("cancelled");
    await owner.getByRole("button", { name: `Свернуть заказ ${number}` }).click();
    await expect(owner.getByTestId(`packing-${number}`)).toHaveCount(0);

    // Доставки на неделю: выезд с назначенным своим водителем
    await owner.goto("/owner/delivery?d=week");
    await expect(owner.getByTestId("trips-day")).toContainText("везёт ваш водитель Сергей Иванов");
    await owner.getByRole("link", { name: "Завтра" }).click();
    await expect(owner).toHaveURL(/d=tomorrow/);

    // Выплаты: реквизиты (шифруются, показываем маску) и акт сверки
    await owner.goto("/owner/payouts");
    await expect(owner.getByTestId("payout-summary")).toContainText("БЛИЖАЙШАЯ ВЫПЛАТА");
    await owner.getByRole("button", { name: "Добавить реквизиты" }).click();
    await owner.getByLabel("ПОЛУЧАТЕЛЬ").fill("ООО «Бани Истры»");
    await owner.getByLabel("РАСЧЁТНЫЙ СЧЁТ").fill("40702810900000004417");
    await owner.getByLabel("БИК").fill("044525225");
    await owner.getByLabel("БАНК").fill("Сбербанк");
    await owner.getByRole("button", { name: "Сохранить реквизиты" }).click();
    await expect(owner.getByTestId("payout-details")).toContainText("р/с ••••4417, Сбербанк");
    await expect(owner.getByTestId("payout-details")).not.toContainText("40702810900000004417");
    const act = await owner.request.get("/api/payouts/act");
    expect(act.status()).toBe(200);
    expect(act.headers()["content-type"]).toContain("text/csv");
    await ctx.close();
    await ownerCtx.close();
  });
});
