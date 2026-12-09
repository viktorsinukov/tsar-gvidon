import { test, expect, type Browser, type Page } from "@playwright/test";
import { randomPhone, sqlValue, staffIp, staffWith2FA } from "./helpers";

const CRM = "http://localhost:3300";

async function crmAs(browser: Browser, role: string): Promise<Page> {
  const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": staffIp() } });
  const page = await ctx.newPage();
  await staffWith2FA(page, role);
  await page.goto("/admin");
  await page.getByTestId("open-crm").click();
  await expect(page).toHaveURL(`${CRM}/`);
  return page;
}

/** CRM этап 1: воронки, сделки, контакты; «только свои»; телефон зашифрован и показывается с записью в журнал. */
test.describe("CRM: контакты и воронки", () => {
  test("продажник ведёт сделку владельца бани от лида до проигрыша с причиной", async ({ browser }) => {
    const sales = await crmAs(browser, "sales");
    await sales.goto(`${CRM}/deals`);
    await expect(sales.getByRole("link", { name: "Владельцы бань" })).toHaveAttribute("aria-current", "page");
    await expect(sales.getByTestId("deal-board")).toContainText("Лид найден");
    await expect(sales.getByTestId("deal-board")).toContainText("Первый заказ выполнен");

    // Без основания обработки данных контакт не создаётся
    const phone = randomPhone();
    await sales.getByTestId("deal-new").click();
    const form = sales.getByTestId("deal-form");
    await form.getByLabel("Название сделки").fill("Бочки Истра — подключение");
    await form.getByLabel("Имя или название").fill("Пётр Банников");
    await form.getByLabel("Рабочий телефон").fill(`+7${phone}`);
    await sales.getByRole("button", { name: "Создать сделку" }).click();
    await expect(sales.getByTestId("crm-error")).toContainText("основание");

    await form.getByLabel("Название сделки").fill("Бочки Истра — подключение");
    await form.getByLabel("Имя или название").fill("Пётр Банников");
    await form.getByLabel("Рабочий телефон").fill(`+7${phone}`);
    await form.getByLabel("Город").fill("Истра");
    await form.getByLabel("Источник").selectOption("Сайт или соцсеть владельца");
    await form.getByLabel(/Или основание делового контакта/).fill("Сайт владельца, страница «Контакты»");
    await form.getByLabel("Сумма, ₽").fill("30000");
    await sales.getByRole("button", { name: "Создать сделку" }).click();
    await expect(sales.getByTestId("deal-title")).toHaveText("Бочки Истра — подключение");
    await expect(sales.getByTestId("deal-stage")).toHaveText("Лид найден");
    await expect(sales.getByTestId("deal-history")).toContainText("Сделка создана");
    const dealId = sales.url().split("/").pop() ?? "";

    // Телефон в базе только зашифрованным
    expect(sqlValue(`SELECT phone_last4 FROM crm_contacts WHERE id = (SELECT contact_id FROM crm_deals WHERE id = '${dealId}')`)).toBe(phone.slice(-4));
    expect(sqlValue(`SELECT count(*) FROM crm_contacts WHERE encode(phone_enc, 'escape') LIKE '%${phone}%'`)).toBe("0");

    // Перевод по этапам и заметка
    await sales.getByLabel("Этап").selectOption({ label: "3. Диалог по условиям" });
    await sales.getByTestId("deal-move").click();
    await expect(sales.getByTestId("deal-stage")).toHaveText("Диалог по условиям");
    await expect(sales.getByTestId("deal-history")).toContainText("Лид найден → Диалог по условиям");
    await sales.getByLabel("Заметка").fill("Боится поломок, прислать регламент залога");
    await sales.getByTestId("note-add").click();
    await expect(sales.getByTestId("deal-history")).toContainText("прислать регламент залога");

    // Проигрыш — только с причиной из списка
    await sales.getByTestId("deal-lost").click();
    await expect(sales.getByTestId("crm-error")).toContainText("причину");
    await sales.getByLabel("Причина проигрыша").selectOption("Боится поломок и ущерба");
    await sales.getByTestId("deal-lost").click();
    await expect(sales.getByTestId("deal-status")).toHaveText("Проиграна: Боится поломок и ущерба");

    // Карточка контакта: полный номер по кнопке, показ — в журнал
    await sales.getByRole("link", { name: "Пётр Банников" }).click();
    await expect(sales.getByTestId("contact-consent")).toContainText("деловой контакт");
    await sales.getByTestId("reveal-phone").click();
    await expect(sales.getByTestId("contact-phone")).toHaveText(`+7${phone}`);
    expect(Number(sqlValue(`SELECT count(*) FROM audit_log WHERE action = 'crm.contact.reveal_phone'`))).toBeGreaterThan(0);

    // Повтор номера — отсылка к существующему контакту
    await sales.goto(`${CRM}/deals`);
    await sales.getByTestId("deal-new").click();
    await form.getByLabel("Название сделки").fill("Дубль");
    await form.getByLabel("Имя или название").fill("Пётр Банников");
    await form.getByLabel("Рабочий телефон").fill(`8${phone}`);
    await form.getByLabel(/Есть согласие на обработку/).check();
    await sales.getByRole("button", { name: "Создать сделку" }).click();
    await expect(sales.getByTestId("crm-error")).toContainText("уже есть");
    await expect(sales.getByRole("link", { name: "Открыть существующий контакт" })).toBeVisible();

    // Другой продажник чужую сделку не видит, маркетинг сделки не создаёт
    const other = await crmAs(browser, "sales");
    expect((await other.goto(`${CRM}/deals/${dealId}`))?.status()).toBe(404);
    await other.goto(`${CRM}/contacts?q=${phone.slice(-4)}`);
    await expect(other.getByTestId("contacts-table")).not.toContainText("Пётр Банников");
    const mkt = await crmAs(browser, "marketing");
    await mkt.goto(`${CRM}/deals`);
    await expect(mkt.getByTestId("deal-new")).toHaveCount(0);
  });
});
