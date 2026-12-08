import { expect, test } from "@playwright/test";
import { lastSms, login, mskLocal, publishedBath, randomPhone, sqlValue } from "./helpers";

test.describe("Подарочные сертификаты по прототипам 1с и 7.5", () => {
  test("покупка → SMS получателю → смена номера → получатель входит → оплачивает баню сертификатом", async ({ browser }) => {
    test.setTimeout(180_000);
    const buyerCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.190" } });
    const buyer = await buyerCtx.newPage();
    // Гость заполняет форму, оплата ведёт на вход и возвращает заполненную форму
    await buyer.goto("/sertifikaty");
    await buyer.getByRole("radio", { name: /10 000 ₽/ }).click();
    await buyer.getByRole("button", { name: "Увеличить сумму" }).click();
    await expect(buyer.getByTestId("gift-amount")).toHaveText("10 500 ₽");
    await buyer.getByRole("button", { name: "Уменьшить сумму" }).click();
    const wrong = randomPhone();
    const right = randomPhone();
    await buyer.getByLabel("ИМЯ ПОЛУЧАТЕЛЯ").fill("Олег");
    await buyer.getByLabel("ТЕЛЕФОН ПОЛУЧАТЕЛЯ *").fill(`8${wrong}`);
    await buyer.getByRole("button", { name: "Мне — вручу сам" }).click();
    await expect(buyer.getByLabel("ВАША ПОЧТА")).toBeVisible();
    await buyer.getByRole("button", { name: "На почту получателя" }).click();
    await buyer.getByRole("button", { name: "В день праздника" }).click();
    await expect(buyer.getByLabel("ДАТА")).toBeVisible();
    await buyer.getByRole("button", { name: "Сразу после оплаты" }).click();
    await buyer.getByLabel("ОТ КОГО").fill("Марина");
    await buyer.getByRole("button", { name: /^Войти и оплатить/ }).click();
    await expect(buyer).toHaveURL(/\/login\?next=/);
    const buyerPhone = randomPhone();
    await buyer.getByLabel("Телефон").fill(buyerPhone);
    await buyer.getByRole("button", { name: "Получить код" }).click();
    await buyer.getByLabel("Код из SMS").fill((await lastSms(buyerPhone, /\b\d{6}\b/)).match(/\b(\d{6})\b/)![1]!);
    await buyer.getByRole("checkbox").check();
    await buyer.getByRole("button", { name: "Войти" }).click();
    await expect(buyer).toHaveURL(/\/sertifikaty$/);
    await expect(buyer.getByLabel("ИМЯ ПОЛУЧАТЕЛЯ")).toHaveValue("Олег");
    await buyer.getByRole("checkbox", { name: /Согласен с офертой/ }).check();
    await buyer.getByRole("button", { name: "Оплатить 10 000 ₽" }).click();
    await expect(buyer.getByTestId("gift-paid")).toContainText(/GVD-\w{4}-\w{2}/);
    const code = (await buyer.getByTestId("gift-paid").textContent())!.match(/GVD-\w{4}-\w{2}/)![0];
    expect(await lastSms(wrong, /GVD-/)).toContain("Марина дарит вам 10 000 ₽");
    expect(sqlValue(`SELECT count(*) FROM gift_certificates WHERE code = '${code}' AND encode(recipient_phone_enc, 'escape') LIKE '%${wrong}%'`)).toBe("0");

    // Покупатель исправляет номер, пока подарок не активирован
    await buyer.getByRole("link", { name: "Открыть «Мои сертификаты» →" }).click();
    const row = buyer.getByTestId("gifted-row").filter({ hasText: code });
    await expect(row).toContainText("ждёт получателя");
    await row.getByRole("button", { name: "Изменить номер" }).click();
    await row.getByLabel("Новый номер получателя").fill(right);
    await row.getByRole("button", { name: "Сохранить номер" }).click();
    expect(await lastSms(right, /GVD-/)).toContain(code);

    // Получатель входит по своему номеру — сертификат уже в кабинете
    const { id: bathId } = await publishedBath(browser, `Баня-подарок ${Date.now()}`, "198.51.100.191");
    const recCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.192" } });
    const rec = await recCtx.newPage();
    await login(rec, right);
    await expect(rec).toHaveURL(/\/account$/);
    expect(sqlValue(`SELECT status FROM gift_certificates WHERE code = '${code}'`)).toBe("active");
    await rec.goto("/account/certificates");
    await expect(rec.getByTestId("my-cert")).toContainText("Остаток 10 000 ₽");
    await expect(rec.getByTestId("my-cert")).toContainText("ПОДАРОК · ОТ: МАРИНА");
    await buyer.reload();
    await expect(buyer.getByTestId("gifted-row").filter({ hasText: code })).toContainText("получен");

    // Бронь и оплата сертификатом (аренда с доставкой — ровно 10 000 ₽, доплата не нужна)
    const q = `addr=Истра&lat=55.9196&lng=36.8642&from=${mskLocal(12, 12)}&to=${mskLocal(13, 12)}`;
    await rec.goto(`/checkout?bath=${bathId}&${q}&step=3`);
    await expect(rec.getByTestId("cert-pay")).toContainText("Спишем с сертификата");
    await expect(rec.getByTestId("cert-pay")).toContainText("Доплата не нужна");
    await rec.getByRole("checkbox", { name: /Согласен с офертой/ }).check();
    await rec.getByRole("button", { name: /^Оплатить/ }).click();
    await expect(rec.getByTestId("booking-sent")).toBeVisible();
    expect(sqlValue(`SELECT balance FROM gift_certificates WHERE code = '${code}'`)).toBe("0");
    expect(sqlValue(`SELECT p.method || '|' || p.cert_used FROM payments p JOIN orders o ON o.payment_id = p.id WHERE o.bath_id = '${bathId}' ORDER BY p.created_at DESC LIMIT 1`)).toBe("certificate|1000000");

    // Отмена заказа: деньги с сертификата возвращаются на сертификат
    await rec.getByRole("link", { name: "Открыть личный кабинет" }).click();
    await rec.getByRole("button", { name: "Отменить заказ" }).click();
    await rec.getByRole("button", { name: "Да, отменить" }).click();
    await expect(rec.getByTestId("order-status")).toHaveText("Отменён");
    expect(sqlValue(`SELECT balance FROM gift_certificates WHERE code = '${code}'`)).toBe("1000000");
    await rec.goto("/account/certificates");
    await expect(rec.getByTestId("my-cert")).toContainText("Остаток 10 000 ₽");
    await recCtx.close();
    await buyerCtx.close();
  });

  test("код с открытки: SMS-подтверждение на привязанный номер; возврат денег до вручения", async ({ browser }) => {
    test.setTimeout(120_000);
    const buyerCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.193" } });
    const buyer = await buyerCtx.newPage();
    await login(buyer, randomPhone());
    await expect(buyer).toHaveURL(/\/account$/);
    const holder = randomPhone();
    const r = await buyer.evaluate(
      async (body) => (await fetch("/api/certificates", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })).json() as Promise<{ code: string }>,
      { amount: 5000, recipientName: "Анна", recipientPhone: holder, fromName: "Пётр", message: "", emailTo: "buyer", email: null, sendAt: null, method: "sbp", consent: true },
    );
    expect(JSON.stringify(r)).toContain("GVD-");
    const code = r.code;

    const otherCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.194" } });
    const other = await otherCtx.newPage();
    await login(other, randomPhone());
    await expect(other).toHaveURL(/\/account$/);
    await other.goto("/account/certificates");
    await other.getByLabel("Код сертификата").fill(code.toLowerCase().replace(/-/g, ""));
    await other.getByRole("button", { name: "Активировать" }).click();
    await expect(other.getByTestId("claim-message")).toContainText("Отправили SMS-код");
    const sms = await lastSms(holder, /подтверждение сертификата/);
    await other.getByLabel("Код из SMS для сертификата").fill(sms.match(/\b(\d{6})\b/)![1]!);
    await other.getByRole("button", { name: "Подтвердить" }).click();
    await expect(other.getByTestId("claim-message")).toContainText("Сертификат теперь у вас");
    await expect(other.getByTestId("my-cert")).toContainText("Остаток 5 000 ₽");

    // Подарок «в день праздника» ещё не вручён — деньги можно вернуть
    const later = await buyer.evaluate(
      async (body) => (await fetch("/api/certificates", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })).json() as Promise<{ code: string }>,
      { amount: 7000, recipientName: "Мама", recipientPhone: randomPhone(), fromName: "Сын", message: "С праздником", emailTo: "recipient", email: "mama@example.ru", sendAt: mskLocal(20, 9), method: "card", consent: true },
    );
    await buyer.goto("/account/certificates");
    const row = buyer.getByTestId("gifted-row").filter({ hasText: later.code });
    await expect(row).toContainText("придёт");
    await row.getByRole("button", { name: "Вернуть деньги" }).click();
    await row.getByRole("button", { name: "Да, вернуть" }).click();
    await expect(buyer.getByTestId("gifted-row").filter({ hasText: later.code })).toContainText("деньги возвращены");
    await otherCtx.close();
    await buyerCtx.close();
  });
});
