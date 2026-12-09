import { test, expect } from "@playwright/test";
import { call, sqlValue, staffIp, staffWith2FA } from "./helpers";
// Порт CRM задан в playwright.config.ts (второй webServer)
const CRM = "http://localhost:3300";

/** CRM — отдельное приложение: вход только пропуском из админки, права по общей матрице, свой пользователь базы. */
test.describe("CRM: отдельное приложение", () => {
  test("продажник входит из админки, пропуск одноразовый, снятая роль закрывает CRM", async ({ browser }) => {
    const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": staffIp() } });
    const sales = await ctx.newPage();
    const salesPhone = await staffWith2FA(sales, "sales");

    // Без сессии CRM отправляет на страницу входа через админку
    await sales.goto(`${CRM}/`);
    await expect(sales).toHaveURL(`${CRM}/login`);
    await expect(sales.getByTestId("crm-login")).toContainText("через админку");

    await sales.goto("/admin");
    await sales.getByTestId("open-crm").click();
    await expect(sales).toHaveURL(`${CRM}/`);
    await expect(sales.getByTestId("crm-user")).toContainText("Продажи");
    await expect(sales.getByTestId("crm-modules")).toContainText("Воронки и сделки");
    await expect(sales.getByTestId("crm-orders-stats")).toBeVisible();

    // Пропуск срабатывает один раз
    const pass = await sales.request.get("/api/admin/crm", { maxRedirects: 0 });
    expect(pass.status()).toBe(303);
    const link = pass.headers()["location"] ?? "";
    expect(link).toContain(`${CRM}/sso?t=`);
    await sales.goto(link);
    await expect(sales).toHaveURL(`${CRM}/`);
    await sales.goto(link);
    await expect(sales).toHaveURL(`${CRM}/login?e=invalid`);

    // Администратор снимает роль — CRM закрывается сразу, без выхода
    await sales.goto(`${CRM}/`);
    await expect(sales.getByTestId("crm-user")).toBeVisible();
    const actx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": staffIp() } });
    const admin = await actx.newPage();
    await staffWith2FA(admin, "admin");
    expect((await call(admin, "POST", "/api/admin/staff", { phone: `+7${salesPhone}`, systemRoles: ["procurement"], customRoleIds: [] })).status).toBe(200);
    await sales.goto(`${CRM}/`);
    await expect(sales).toHaveURL(`${CRM}/login`);
    expect(Number(sqlValue(`SELECT count(*) FROM audit_log WHERE action = 'crm.login'`))).toBeGreaterThan(0);
    await actx.close();
    await ctx.close();
  });

  test("без права на CRM пропуск не выдаётся; выход закрывает сессию; у CRM минимальные права в базе", async ({ browser }) => {
    const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": staffIp() } });
    const buyer = await ctx.newPage();
    await staffWith2FA(buyer, "procurement");
    await expect(buyer.getByTestId("open-crm")).toHaveCount(0);
    expect((await buyer.request.get("/api/admin/crm", { maxRedirects: 0 })).status()).toBe(404);

    const ctx2 = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": staffIp() } });
    const caller = await ctx2.newPage();
    await staffWith2FA(caller, "call_center");
    await caller.getByTestId("open-crm").click();
    await expect(caller).toHaveURL(`${CRM}/`);
    await caller.getByRole("button", { name: "Выйти" }).click();
    await expect(caller).toHaveURL(`${CRM}/login`);
    await caller.goto(`${CRM}/`);
    await expect(caller).toHaveURL(`${CRM}/login`);

    // Пользователь базы CRM: представления — да; телефоны, сессии сайта и чтение журнала — нет
    const priv = (obj: string, p = "SELECT") => sqlValue(`SELECT has_table_privilege('gvidon_crm', '${obj}', '${p}')`);
    expect(priv("crm_staff_access_v")).toBe("t");
    expect(priv("crm_orders_daily_v")).toBe("t");
    expect(priv("users")).toBe("f");
    expect(priv("sessions")).toBe("f");
    expect(priv("orders")).toBe("f");
    expect(priv("audit_log")).toBe("f");
    expect(priv("audit_log", "INSERT")).toBe("t");
    await ctx.close();
    await ctx2.close();
  });
});
