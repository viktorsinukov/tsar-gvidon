import { expect, test } from "@playwright/test";
import { completeOrder, login, newConfirmedOrder, publishedBath, randomPhone, sql, staffIp, staffWith2FA } from "./helpers";

test.describe("Этап 5 (часть 1): начисления, тарифы, услуги, реестр выплат", () => {
  test("завершённый заказ → начисления владельцу с комиссией; Приоритет, услуга и подъём в поиске списываются из выплат", async ({ browser }) => {
    test.setTimeout(240_000);
    const title = `Баня для денег ${Date.now()}`;
    const { id: bathId, owner, ctx } = await publishedBath(browser, title, "198.51.100.60");
    const clientCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.61" } });
    const client = await clientCtx.newPage();
    const phone = randomPhone();
    await login(client, phone);
    await expect(client).toHaveURL(/\/account$/);

    // Адрес в Истре — в пределах бесплатных 10 км, доставка 0 ₽; аренда 1 сутки = 10 000 ₽
    const orderId = await newConfirmedOrder(client, owner, bathId, 5);
    await completeOrder(client, owner, phone, orderId);

    await owner.goto("/owner/payouts");
    await expect(owner.getByTestId("sum-accrued")).toHaveText(/10\s000\s₽/);
    await expect(owner.getByTestId("sum-withheld")).toHaveText(/1\s500\s₽/); // комиссия «Старт» 15 %
    await expect(owner.getByTestId("sum-total")).toHaveText(/8\s500\s₽/);
    await expect(owner.getByTestId("ledger-rows")).toContainText("Комиссия");

    // Фильтр по виду
    await owner.getByLabel("Вид").selectOption("commission");
    await owner.getByRole("button", { name: "Показать" }).click();
    await expect(owner.getByTestId("sum-accrued")).toHaveText(/^0\s₽$/);
    await expect(owner.getByTestId("ledger-rows").locator("tbody tr")).toHaveCount(1);

    // Тариф «Приоритет»: абонплата 5 000 ₽ за текущий месяц
    await owner.getByRole("link", { name: "Услуги" }).click();
    await owner.getByTestId("tariff-priority").getByRole("button", { name: "Перейти на этот тариф" }).click();
    await owner.getByTestId("confirm-priority").getByRole("button", { name: "Отмена" }).click();
    await owner.getByTestId("tariff-priority").getByRole("button", { name: "Перейти на этот тариф" }).click();
    await expect(owner.getByTestId("confirm-priority")).toContainText("абонплата 5 000 ₽/мес");
    await owner.getByTestId("confirm-priority").getByRole("button", { name: "Подтвердить" }).click();
    await expect(owner.getByTestId("tariff-priority")).toContainText("Текущий тариф");
    await expect(owner.getByTestId("charges")).toContainText("Тариф «Приоритет»");
    // Услуга «Показ допов» — 2 000 ₽/мес
    await owner.getByRole("button", { name: "Подключить: Показ допов в выдаче" }).click();
    await expect(owner.getByRole("button", { name: "Отключить: Показ допов в выдаче" })).toBeVisible();
    // Поднять в поиске — 1 500 ₽
    await owner.getByRole("button", { name: `Поднять: ${title}` }).click();
    await expect(owner.getByTestId("boosts")).toContainText("поднята до");

    await owner.goto("/owner/payouts");
    await expect(owner.getByTestId("sum-withheld")).toHaveText(/10\s000\s₽/); // 1 500 + 5 000 + 2 000 + 1 500
    await expect(owner.getByTestId("sum-total")).toHaveText(/^0\s₽$/);

    // Повторное подключение в том же месяце не списывает второй раз
    await owner.goto("/owner/services");
    await owner.getByRole("button", { name: "Отключить: Показ допов в выдаче" }).click();
    await owner.getByRole("button", { name: "Подключить: Показ допов в выдаче" }).click();
    await expect(owner.getByRole("button", { name: "Отключить: Показ допов в выдаче" })).toBeVisible();
    await owner.goto("/owner/payouts");
    await expect(owner.getByTestId("sum-withheld")).toHaveText(/10\s000\s₽/);

    // Заявка на «Бренд»
    await owner.goto("/owner/services");
    await owner.getByTestId("tariff-brand").getByRole("button", { name: "Подать заявку на бренд" }).click();
    await owner.getByTestId("confirm-brand").getByRole("button", { name: "Подтвердить" }).click();
    await expect(owner.getByTestId("tariff-brand")).toContainText("Заявка отправлена");

    await clientCtx.close();
    await ctx.close();
  });

  test("реестр выплат за закрытый период: формирование, долг переносится, отметка о выплате, CSV", async ({ browser }) => {
    test.setTimeout(120_000);
    const ownerPhone = randomPhone();
    const debtorPhone = randomPhone();
    const mk = async (phone: string, ip: string) => {
      const c = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": ip } });
      const p = await c.newPage();
      await login(p, phone);
      await expect(p).toHaveURL(/\/account$/);
      await c.close();
    };
    await mk(ownerPhone, "198.51.100.62");
    await mk(debtorPhone, "198.51.100.63");
    // Проводки прошлого периода (журнал только дополняется — вставляем задним числом напрямую в тестовую базу)
    const ins = (phone: string, kind: string, amount: number, key: string) =>
      sql(
        `INSERT INTO ledger_entries (id, recipient_id, kind, amount, idempotency_key, created_at) SELECT gen_random_uuid(), id, '${kind}', ${amount}, '${key}', now() - interval '20 days' FROM users WHERE phone = '+7${phone}'`,
      );
    ins(ownerPhone, "rent", 2_345_600, `test:${ownerPhone}:rent`);
    ins(ownerPhone, "commission", 351_800, `test:${ownerPhone}:commission`);
    ins(debtorPhone, "penalty", 300_000, `test:${debtorPhone}:penalty`);

    const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": staffIp() } });
    const fin = await ctx.newPage();
    await staffWith2FA(fin, "finance");
    await fin.getByRole("link", { name: "Выплаты" }).click();
    await fin.getByRole("button", { name: "Сформировать реестр" }).click();
    await expect(fin.getByTestId("registry-message")).toContainText("Создано выплат:");
    const row = fin.getByTestId("payouts").locator("tr", { hasText: /19\s938\s₽/ }); // 23 456 − 3 518
    await expect(row).toBeVisible();
    // Должник с итогом ≤ 0 в реестр не попадает: в периоде одна выплата
    await expect(fin.getByTestId("payouts").locator("tbody tr")).toHaveCount(1);

    // Повторное формирование ничего не задваивает
    await fin.getByRole("button", { name: "Сформировать реестр" }).click();
    await expect(fin.getByTestId("payouts").locator("tr", { hasText: /19\s938\s₽/ })).toHaveCount(1);

    // Платёжки для банка: без реквизитов платформы файл не отдаётся, проверка показывает, чего не хватает
    const bankHref = (await fin.getByRole("link", { name: "Платёжки для банка" }).getAttribute("href")) as string;
    expect(bankHref).toContain("/api/admin/payouts/bank?period=");
    const check = await fin.request.get(`${bankHref}&check=1`);
    expect(check.status()).toBe(200);
    const checked = (await check.json()) as { payer: string[]; ready: number; skipped: { reasons: string[] }[] };
    expect(checked.payer.length).toBeGreaterThan(0);
    expect(checked.ready + checked.skipped.length).toBe(1);
    expect((await fin.request.get(bankHref)).status()).toBe(409);

    await row.getByRole("button", { name: "Отметить выплаченной" }).click();
    await expect(fin.getByTestId("payouts").locator("tr", { hasText: /19\s938\s₽/ })).toContainText("выплачено");

    const period = new URL(fin.url()).searchParams.get("period");
    const csvUrl = period ? `/api/admin/payouts/csv?period=${period}` : await fin.getByRole("link", { name: "Выгрузить CSV" }).getAttribute("href");
    const csv = await fin.request.get(csvUrl as string);
    expect(csv.status()).toBe(200);
    expect(csv.headers()["content-type"]).toContain("text/csv");
    const text = await csv.text();
    expect(text).toContain("19938.00");
    expect(text).toContain("выплачено");

    // Только финансист: владельцу и аноним — 404
    expect((await browser.newContext().then((c) => c.request.get(csvUrl as string))).status()).toBe(404);
    await ctx.close();
  });
});

test.describe("Реферальная программа", () => {
  test("ссылка → регистрация без бонуса новому → первый завершённый заказ → 1 000 ₽ только пригласившему", async ({ browser }) => {
    test.setTimeout(240_000);
    // Пригласивший — клиент
    const invCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.70" } });
    const inviter = await invCtx.newPage();
    await login(inviter, randomPhone());
    await expect(inviter).toHaveURL(/\/account$/);
    await inviter.getByRole("link", { name: "Пригласи друга" }).click();
    await expect(inviter.getByTestId("referral-qr")).toBeVisible();
    const link = (await inviter.getByTestId("referral-link").textContent()) as string;
    expect(link).toMatch(/\/r\/[A-Z2-9]{7}$/);
    const path = new URL(link).pathname;

    // Приглашённый переходит по ссылке и регистрируется
    const newCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.71" } });
    const invitee = await newCtx.newPage();
    await invitee.goto(path);
    await expect(invitee).toHaveURL(/\/\?ref=1$/);
    const phone = randomPhone();
    await login(invitee, phone);
    await expect(invitee).toHaveURL(/\/account$/);
    // С 11.12.2026 приглашённый бонус не получает — 1 000 ₽ только пригласившему
    await expect(invitee.getByTestId("bonus-balance")).toHaveText(/^0\s₽$/);

    await inviter.reload();
    const funnel = inviter.getByTestId("referral-funnel");
    await expect(funnel).toContainText(/ПЕРЕШЛИ ПО ССЫЛКЕ\s*1/);
    await expect(funnel).toContainText(/ЗАРЕГИСТРИРОВАЛИСЬ\s*1/);
    await expect(inviter.getByTestId("referral-table")).toContainText(`-${phone.slice(-2)}`);
    await expect(inviter.getByTestId("referral-table")).toContainText("ещё не заказывал");

    // Первый заказ приглашённого завершён → пригласившему 1 000 ₽ на бонусный баланс
    const { id: bathId, owner, ctx } = await publishedBath(browser, `Баня для реферала ${Date.now()}`, "198.51.100.72");
    const orderId = await newConfirmedOrder(invitee, owner, bathId, 6);
    await completeOrder(invitee, owner, phone, orderId);

    await inviter.reload();
    await expect(inviter.getByTestId("referral-funnel")).toContainText(/СДЕЛАЛИ ПЕРВЫЙ ЗАКАЗ\s*1/);
    await expect(inviter.getByTestId("referral-table")).toContainText("завершён");
    await expect(inviter.getByTestId("referral-table")).toContainText("+1 000 ₽");
    await inviter.goto("/account");
    await expect(inviter.getByTestId("bonus-balance")).toContainText(/1\s000\s₽/);

    // Подделанная метка не работает: регистрация без привязки
    const fakeCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.73" } });
    await fakeCtx.addCookies([{ name: "gv_ref", value: `${path.split("/").pop()}.${Date.now()}.forged-signature-forged-signatur`, domain: "localhost", path: "/", secure: true, httpOnly: true }]);
    const fake = await fakeCtx.newPage();
    await login(fake, randomPhone());
    await expect(fake).toHaveURL(/\/account$/);
    await expect(fake.getByTestId("bonus-balance")).toHaveText(/^0\s₽$/);

    await fakeCtx.close();
    await ctx.close();
    await newCtx.close();
    await invCtx.close();
  });
});
