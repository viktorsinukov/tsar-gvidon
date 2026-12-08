import { expect, test } from "@playwright/test";
import { loginHere, mskLocal, publishedBath, randomPhone, sql, sqlValue } from "./helpers";

test.describe("Карточка бани и корзина по прототипу", () => {
  test("даты на карточке, чан того же владельца, заявка на банщика, оплата в тестовом режиме — два заказа одной группой", async ({ browser }) => {
    test.setTimeout(180_000);
    const stamp = Date.now();
    const title = `Бочка-корзина ${stamp}`;
    const tubTitle = `Чан-корзина ${stamp}`;
    const first = await publishedBath(browser, title, "198.51.100.180");
    const tub = await publishedBath(browser, tubTitle, "198.51.100.180", { owner: { page: first.owner, ctx: first.ctx }, type: "hot_tub", extra: false });
    const ownerId = sqlValue(`SELECT owner_id FROM baths WHERE id = '${first.id}'`);
    // Услуга «Показ допов»: чан владельца виден под баней
    sql(`INSERT INTO owner_services (id, owner_id, code, active, updated_at) VALUES (gen_random_uuid(), '${ownerId}', 'show_extras', true, now()) ON CONFLICT DO NOTHING`);

    const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.181" } });
    const client = await ctx.newPage();
    await client.goto(`/baths/${first.id}`);
    await expect(client.getByRole("heading", { name: title })).toBeVisible();
    await expect(client.getByTestId("checklist")).toContainText("Парная + предбанник");
    await expect(client.getByTestId("kit")).toContainText("2 шт");
    await expect(client.getByTestId("owner-rules")).toContainText("удержим 2 000");
    // Даты прямо на карточке
    await client.getByLabel("ПРИВЕЗТИ").fill(mskLocal(9, 12));
    await client.getByLabel("ЗАБРАТЬ").fill(mskLocal(10, 14));
    await client.getByLabel("АДРЕС").fill("Звени");
    await client.getByRole("option").getByRole("button", { name: /Звенигород/ }).click();
    await client.getByRole("button", { name: "Посчитать с доставкой" }).click();
    await expect(client.getByTestId("offer-total")).toBeVisible();
    await expect(client.getByTestId("busy-calendar")).toBeVisible();

    // Ещё у этого владельца: чан
    const also = client.getByTestId("also-cards");
    await expect(also).toContainText(tubTitle);
    await also.getByRole("button", { name: /^Заказать/ }).click();
    await expect(also.getByRole("button", { name: "✓ В корзине — убрать" })).toBeVisible();
    await expect(client.getByTestId("cart")).toContainText(tubTitle.toUpperCase());

    // Банщик: 3 часа, 2 взрослых
    await client.getByRole("tab", { name: "Банщик" }).click();
    await client.getByRole("group", { name: "СКОЛЬКО ЧАСОВ НУЖЕН БАНЩИК" }).getByRole("button", { name: "3 ч" }).click();
    await client.getByRole("group", { name: "ВЗРОСЛЫХ" }).getByRole("button", { name: "2", exact: true }).click();
    await client.getByRole("button", { name: "Оставить заявку на банщика" }).click();
    await expect(client.getByTestId("cart")).toContainText("Банщик: 3 ч, 2 взр.");
    await client.getByRole("button", { name: "✓ Заявка добавлена — отменить" }).click();
    await expect(client.getByTestId("cart")).not.toContainText("Банщик:");
    await client.getByRole("button", { name: "Оставить заявку на банщика" }).click();
    await client.getByRole("tab", { name: "Веники" }).click();
    await client.getByRole("button", { name: "Добавить Берёзовый веник" }).click();

    await client.getByRole("link", { name: /^Заказать/ }).click();
    await expect(client.getByTestId("checkout-lines")).toContainText(tubTitle);
    await expect(client.getByTestId("checkout-lines")).toContainText("Заявка на банщика");
    // Убрать веник из заказа
    await client.getByRole("link", { name: "Убрать: Берёзовый веник × 1" }).click();
    await expect(client.getByTestId("checkout-lines")).not.toContainText("Берёзовый веник");
    await client.getByRole("button", { name: "Дальше — вход по SMS" }).click();
    await loginHere(client, randomPhone());
    await expect(client).toHaveURL(/step=3/);
    await client.getByRole("checkbox", { name: /Согласен с офертой/ }).check();
    await client.getByRole("button", { name: /^Оплатить/ }).click();
    await expect(client.getByTestId("booking-sent")).toContainText(title);
    await expect(client.getByTestId("booking-sent")).toContainText(tubTitle);

    const group = new URL(client.url()).searchParams.get("g");
    expect(sqlValue(`SELECT count(*) FROM orders WHERE group_id = '${group}'`)).toBe("2");
    expect(sqlValue(`SELECT count(DISTINCT payment_id) FROM orders WHERE group_id = '${group}'`)).toBe("1");
    expect(sqlValue(`SELECT p.provider || '|' || p.method FROM payments p JOIN orders o ON o.payment_id = p.id WHERE o.group_id = '${group}' LIMIT 1`)).toBe("test|card");
    expect(sqlValue(`SELECT count(*) FROM order_lines l JOIN orders o ON o.id = l.order_id WHERE o.group_id = '${group}' AND l.kind = 'bather'`)).toBe("1");
    // Оба заказа ждут подтверждения владельца, даты бани и чана заняты
    expect(sqlValue(`SELECT count(*) FROM calendar_blocks WHERE bath_id IN ('${first.id}', '${tub.id}') AND order_id IN (SELECT id FROM orders WHERE group_id = '${group}')`)).toBe("2");
    await ctx.close();
    await first.ctx.close();
  });
});
