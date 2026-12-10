import { test, expect, type Browser, type Page } from "@playwright/test";
import { becomeOwner, publishedBath, sqlValue, staffIp, staffWith2FA } from "./helpers";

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

async function newOwnerDeal(sales: Page, title: string, phone10: string) {
  await sales.goto(`${CRM}/deals?p=owners`);
  await sales.getByTestId("deal-new").click();
  const form = sales.getByTestId("deal-form");
  await form.getByLabel("Название сделки").fill(title);
  await form.getByLabel("Имя или название").fill("Владелец бани");
  await form.getByLabel("Рабочий телефон").fill(`+7${phone10}`);
  await form.getByLabel(/Есть согласие на обработку/).check();
  await sales.getByRole("button", { name: "Создать сделку" }).click();
  await expect(sales.getByTestId("deal-title")).toHaveText(title);
}

/** CRM этап 4: сделки владельцев двигаются сами по событиям сайта; отчёты по воронкам, менеджерам и поддержке. */
test.describe("CRM: автоматизации и отчёты", () => {
  test("сделка владельца сама переходит на «Зарегистрирован» и «Баня опубликована»", async ({ browser }) => {
    test.setTimeout(180_000);
    const sales = await crmAs(browser, "sales");

    // Владелец уже зарегистрирован на сайте
    const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.150" } });
    const registered = await ctx.newPage();
    const regPhone = await becomeOwner(registered);
    await newOwnerDeal(sales, "Авто: зарегистрирован", regPhone);
    await sales.reload();
    await expect(sales.getByTestId("deal-stage")).toHaveText("Зарегистрирован");
    await expect(sales.getByTestId("deal-history")).toContainText("Автоматически: Лид найден → Зарегистрирован");

    // Владелец с опубликованной баней
    const { id: bathId } = await publishedBath(browser, `Баня-авто ${Date.now()}`, "198.51.100.151");
    const pubPhone = sqlValue(`SELECT substr(u.phone, 3) FROM baths b JOIN users u ON u.id = b.owner_id WHERE b.id = '${bathId}'`);
    await newOwnerDeal(sales, "Авто: опубликована", pubPhone);
    await sales.reload();
    await expect(sales.getByTestId("deal-stage")).toHaveText("Баня опубликована");
    await expect(sales.getByTestId("deal-history")).toContainText("баня опубликована");
    await ctx.close();
  });

  test("контакт без аккаунта на сайте уходит в конец очереди проверки, а не заслоняет остальных", async ({ browser }) => {
    const sales = await crmAs(browser, "sales");
    const phone = `9${String(Date.now()).slice(-9)}`;
    await newOwnerDeal(sales, "Авто: ещё не на сайте", phone);
    await sales.reload();
    await expect(sales.getByTestId("deal-stage")).toHaveText("Лид найден");
    const contact = sqlValue(`SELECT c.id FROM crm_deals d JOIN crm_contacts c ON c.id = d.contact_id WHERE d.title = 'Авто: ещё не на сайте' ORDER BY d.created_at DESC LIMIT 1`);
    await expect.poll(() => sqlValue(`SELECT relink_checked_at IS NOT NULL FROM crm_contacts WHERE id = '${contact}'`)).toBe("t");
  });

  test("отчёты видят администратор и аналитик, продажник — нет", async ({ browser }) => {
    const sales = await crmAs(browser, "sales");
    await expect(sales.getByRole("link", { name: "Отчёты" })).toHaveCount(0);
    expect((await sales.goto(`${CRM}/reports`))?.url()).toBe(`${CRM}/`);

    const admin = await crmAs(browser, "admin");
    await admin.getByRole("link", { name: "Отчёты" }).click();
    await expect(admin.getByTestId("report-owners")).toContainText("Лид найден");
    await expect(admin.getByTestId("report-owners")).toContainText("Сделок за период");
    await expect(admin.getByTestId("report-managers")).toBeVisible();
    await expect(admin.getByTestId("report-support")).toContainText("Первый ответ");

    const analyst = await crmAs(browser, "analyst");
    await analyst.goto(`${CRM}/reports?d=90`);
    await expect(analyst.getByTestId("report-corporate")).toBeVisible();
  });
});
