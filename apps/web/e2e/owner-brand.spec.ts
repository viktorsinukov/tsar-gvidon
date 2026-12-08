import { expect, test } from "@playwright/test";
import { loginHere, mskLocal, publishedBath, randomPhone, sql, sqlValue, staffIp, staffWith2FA } from "./helpers";

const POOL = "Надувной бассейн 3 × 2 м";

test.describe("Фирменные допы «Царь Гвидон» (прототип 5.8)", () => {
  test("покупка в тестовом режиме, поставка от закупок, размещение — клиент заказывает вместе с баней", async ({ browser }) => {
    test.setTimeout(240_000);
    const stamp = Date.now();
    const title = `Баня-бренд ${stamp}`;
    const ownerName = `Владелец-бренд ${stamp}`;
    const { id: bathId, owner, ctx: ownerCtx } = await publishedBath(browser, title, "198.51.100.200");
    const ownerId = sqlValue(`SELECT owner_id FROM baths WHERE id = '${bathId}'`);

    // Без тарифа «Бренд» кнопки неактивны
    await owner.goto("/owner/brand");
    await expect(owner.getByTestId("brand-tariff")).toContainText("только на тарифе «Бренд»");
    await expect(owner.getByTestId(`brand-pool`).getByRole("button", { name: /^Купить/ })).toBeDisabled();

    sql(`UPDATE partner_profiles SET tariff = 'brand' WHERE user_id = '${ownerId}'`);
    sql(`UPDATE users SET name = '${ownerName}' WHERE id = '${ownerId}'`);
    await owner.reload();
    await expect(owner.getByTestId("brand-tariff")).toContainText("Ваш тариф «Бренд»");

    // Купить купель и передумать
    await owner.getByTestId("brand-kupel").getByRole("button", { name: /^Купить/ }).click();
    await expect(owner.getByTestId("brand-confirm")).toContainText("Тестовый режим");
    await owner.getByRole("button", { name: "Отмена" }).click();
    await expect(owner.getByTestId("brand-confirm")).toHaveCount(0);

    // Купить бассейн: в обработке
    await owner.getByTestId("brand-pool").getByRole("button", { name: "Купить · 14 900 ₽" }).click();
    await owner.getByRole("button", { name: "Оплатить 14 900 ₽" }).click();
    await expect(owner.getByTestId("brand-pool").getByTestId("brand-status")).toHaveText("⏳ Заказ в обработке");
    await expect(owner.getByTestId("brand-owned")).toContainText("Куплено позиций: 1");
    expect(sqlValue(`SELECT purpose || '|' || provider || '|' || amount FROM payments WHERE client_id = '${ownerId}' ORDER BY created_at DESC LIMIT 1`)).toBe("brand|test|1490000");
    // Категории переключаются
    await owner.getByRole("tab", { name: /Огонь и еда/ }).click();
    await expect(owner.getByTestId("brand-grill")).toBeVisible();
    await owner.getByRole("tab", { name: /Вода и охлаждение/ }).click();

    // Отдел закупок: дата поставки и «доставлено на стоянку»
    const staffCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": staffIp() } });
    const staff = await staffCtx.newPage();
    await staffWith2FA(staff, "procurement");
    await staff.goto("/admin/brand");
    const row = staff.getByTestId("brand-queue-row").filter({ hasText: ownerName });
    await row.getByLabel(`Дата поставки: ${POOL}`).fill(mskLocal(5, 12).slice(0, 10));
    await row.getByRole("button", { name: "Назначить поставку" }).click();
    await expect(row).toContainText("ждёт поставку");
    await owner.reload();
    await expect(owner.getByTestId("brand-pool").getByTestId("brand-status")).toContainText("🚚 Ожидаем поставку");
    await row.getByLabel(`Номера бирок: ${POOL}`).fill("TG-1001");
    await row.getByRole("button", { name: "Доставлено на стоянку" }).click();
    await expect(staff.getByTestId("brand-queue-row").filter({ hasText: ownerName })).toHaveCount(0);
    await staffCtx.close();

    // Владелец размещает, скрывает, снова размещает и докупает ещё один
    await owner.reload();
    await expect(owner.getByTestId("brand-pool").getByTestId("brand-status")).toHaveText("📦 Доставлено на стоянку");
    await owner.getByRole("button", { name: `Разместить для клиента: ${POOL}` }).click();
    await expect(owner.getByTestId("brand-pool").getByTestId("brand-status")).toHaveText("✓ Доступно клиентам всех ваших бань");
    await owner.getByRole("button", { name: `Скрыть от клиентов: ${POOL}` }).click();
    await expect(owner.getByTestId("brand-pool").getByTestId("brand-status")).toHaveText("Скрыто от клиентов");
    await owner.getByRole("button", { name: `Разместить для клиента: ${POOL}` }).click();
    await expect(owner.getByTestId("brand-pool").getByTestId("brand-status")).toHaveText("✓ Доступно клиентам всех ваших бань");
    await owner.getByRole("button", { name: `Докупить: ${POOL}` }).click();
    await owner.getByRole("button", { name: "Оплатить 14 900 ₽" }).click();
    await expect(owner.getByTestId("brand-pool").getByTestId("brand-qty")).toHaveText("2 шт");

    // Опубликованная баня: правила меняются без повторной проверки
    await owner.goto(`/owner/baths/${bathId}?step=4`);
    await owner.getByRole("textbox", { name: "Правила бани" }).fill("Не курить внутри. Дрова — только из комплекта.");
    await owner.getByRole("button", { name: "Сохранить правила" }).click();
    await expect(owner.getByTestId("wizard-message")).toContainText("Сохранено");
    await expect(owner.getByTestId("bath-status")).toHaveText("Опубликована");

    // Сводка: блок фирменных допов, скрыть и вернуть
    await owner.goto("/owner");
    const block = owner.getByTestId("summary-brand");
    await expect(block).toContainText("✓ Куплено · клиенты видят");
    await block.getByRole("button", { name: `Скрыть от клиентов: ${POOL}` }).click();
    await expect(block).toContainText("Куплено · скрыто от клиентов");
    await block.getByRole("button", { name: `Показывать клиентам: ${POOL}` }).click();
    await expect(block).toContainText("✓ Куплено · клиенты видят");

    // Клиент: вкладка «★ Фирменные» в карточке бани, заказ вместе с баней
    const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.202" } });
    const client = await ctx.newPage();
    await client.goto(`/baths/${bathId}`);
    await client.getByLabel("ПРИВЕЗТИ").fill(mskLocal(9, 12));
    await client.getByLabel("ЗАБРАТЬ").fill(mskLocal(10, 14));
    await client.getByLabel("АДРЕС").fill("Звени");
    await client.getByRole("option").getByRole("button", { name: /Звенигород/ }).click();
    await client.getByRole("button", { name: "Посчитать с доставкой" }).click();
    await client.getByRole("tab", { name: /★ Фирменные/ }).click();
    await expect(client.getByTestId("brand-tab")).toContainText("Свободно 2 шт на ваши даты");
    await client.getByRole("button", { name: `Добавить ${POOL}` }).click();
    await client.getByRole("button", { name: `Добавить ${POOL}` }).click();
    await expect(client.getByTestId(`qty-${POOL}`)).toHaveText("2");
    await expect(client.getByRole("button", { name: `Добавить ${POOL}` })).toBeDisabled();
    await client.getByRole("button", { name: `Убрать ${POOL}` }).click();
    await expect(client.getByTestId("cart")).toContainText(`★ ${POOL}`);
    await client.getByRole("link", { name: /^Заказать/ }).click();
    await expect(client.getByTestId("checkout-lines")).toContainText(POOL);
    await client.getByRole("button", { name: "Дальше — вход по SMS" }).click();
    await loginHere(client, randomPhone());
    await expect(client).toHaveURL(/step=3/);
    await client.getByRole("checkbox", { name: /Согласен с офертой/ }).check();
    await client.getByRole("button", { name: /^Оплатить/ }).click();
    await expect(client.getByTestId("booking-sent")).toContainText(title);
    expect(sqlValue(`SELECT l.quantity || '|' || (l.meta->>'code') FROM order_lines l JOIN orders o ON o.id = l.order_id WHERE o.bath_id = '${bathId}' AND l.kind = 'branded_extra'`)).toBe("1|pool");

    // У владельца на странице допов — занятость по заказу; на сводке — новая бронь
    await owner.goto("/owner/brand");
    await expect(owner.getByTestId("brand-pool")).toContainText("Свободно 1 из 2");
    await owner.goto("/owner");
    await expect(owner.getByTestId("new-booking")).toContainText(`Новая бронь: ${title}`);
    await owner.getByRole("button", { name: "Отклонить" }).click();
    await owner.getByLabel("ПРИЧИНА ОТКАЗА").fill("Баня на ремонте");
    await owner.getByRole("button", { name: "Отклонить заявку" }).click();
    await expect(owner.getByTestId("new-booking")).toHaveCount(0);
    expect(sqlValue(`SELECT status FROM orders WHERE bath_id = '${bathId}' ORDER BY created_at DESC LIMIT 1`)).toBe("cancelled");
    await ctx.close();
    await ownerCtx.close();
  });
});
