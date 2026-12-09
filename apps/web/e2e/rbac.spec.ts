import { test, expect } from "@playwright/test";
import { call, sqlValue, staffIp, staffWith2FA } from "./helpers";

/** Матрица прав: каждый сотрудник видит только свои разделы, свои роли не дают выгрузок и ПД, себе права не меняют. */
test.describe("роли и доступы", () => {
  test("закупщик и аналитик видят только свои разделы", async ({ browser }) => {
    const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": staffIp() } });
    const buyer = await ctx.newPage();
    await staffWith2FA(buyer, "procurement");
    await expect(buyer.getByRole("link", { name: "Фирменные допы" })).toBeVisible();
    await expect(buyer.getByRole("link", { name: "Выплаты" })).toHaveCount(0);
    expect((await buyer.goto("/admin/payouts"))?.status()).toBe(404);
    expect((await buyer.goto("/admin/audit"))?.status()).toBe(404);
    expect((await buyer.goto("/admin/brand"))?.status()).toBe(200);

    const ctx2 = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": staffIp() } });
    const analyst = await ctx2.newPage();
    await staffWith2FA(analyst, "analyst");
    expect((await analyst.goto("/admin/funnel"))?.status()).toBe(200);
    expect((await call(analyst, "GET", "/api/admin/payouts/csv?period=0")).status).toBe(404);
  });

  test("администратор собирает роль галочками и назначает её", async ({ browser }) => {
    const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": staffIp() } });
    const admin = await ctx.newPage();
    const adminPhone = await staffWith2FA(admin, "admin");
    const name = `Смотрит заказы ${Date.now()}`;

    // Выгрузки и полные ПД — только системной ролью
    expect((await call(admin, "POST", "/api/admin/roles", { name: `${name} x`, permissions: ["payouts.export"] })).status).toBe(400);
    const created = await call(admin, "POST", "/api/admin/roles", { name, permissions: ["orders.view"] });
    expect(created.status).toBe(200);

    const ctx2 = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": staffIp() } });
    const worker = await ctx2.newPage();
    const workerPhone = await staffWith2FA(worker, "marketing");
    const set = await call(admin, "POST", "/api/admin/staff", { phone: `+7${workerPhone}`, systemRoles: [], customRoleIds: [created.data.id as string] });
    expect(set.status).toBe(200);
    expect((await worker.goto("/admin/orders"))?.status()).toBe(200);
    expect((await worker.goto("/admin/funnel"))?.status()).toBe(404);
    expect(Number(sqlValue(`SELECT count(*) FROM audit_log WHERE action = 'staff.roles_set'`))).toBeGreaterThan(0);

    // Себе права не меняют — это делает другой администратор
    expect((await call(admin, "POST", "/api/admin/staff", { phone: `+7${adminPhone}`, systemRoles: ["admin", "finance"], customRoleIds: [] })).status).toBe(409);

    await admin.goto("/admin/roles");
    await expect(admin.getByTestId("roles-matrix")).toContainText(name);

    // То же через экран: новая роль галочками, правка и удаление
    const uiName = `Отзывы ${Date.now()}`;
    await admin.getByTestId("role-new").click();
    const editor = admin.getByTestId("role-editor");
    await editor.getByLabel("Название роли").fill(uiName);
    await editor.getByRole("row", { name: /^Отзывы/ }).getByLabel("менять").check();
    await admin.getByTestId("role-save").click();
    await expect(admin.getByTestId("roles-message")).toContainText("Роль сохранена");
    await expect(admin.getByTestId("roles-matrix")).toContainText(uiName);
    const chip = admin.getByRole("listitem").filter({ hasText: uiName });
    await chip.getByTestId("role-chip").click();
    await expect(editor.getByLabel("Название роли")).toHaveValue(uiName);
    admin.once("dialog", (d) => void d.accept());
    await chip.getByTestId("role-delete").click();
    await expect(admin.getByTestId("roles-message")).toContainText("Роль удалена");
    expect(Number(sqlValue(`SELECT count(*) FROM staff_custom_roles WHERE name = '${uiName}'`))).toBe(0);
  });
});
