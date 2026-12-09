import { readFile } from "node:fs/promises";
import { test, expect, type APIRequestContext, type Browser, type Page } from "@playwright/test";
import { TELEPHONY_FILE, TELEPHONY_SECRET } from "../playwright.config";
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

const event = (request: APIRequestContext, body: Record<string, unknown>, secret = TELEPHONY_SECRET) =>
  request.post(`${CRM}/api/telephony/test`, { headers: { "x-telephony-secret": secret }, data: body });

/** CRM этап 5: звонки оператора попадают в карточку, пропущенный — задача, неизвестный номер — новый контакт, звонок из карточки. */
test("CRM: телефония", async ({ browser, request }) => {
  test.setTimeout(120_000);
  const sales = await crmAs(browser, "sales");
  const ext = String(1000 + Math.floor(Math.random() * 8999));
  await sales.goto(`${CRM}/calls`);
  await sales.getByLabel("Мой внутренний номер у оператора").fill(ext);
  await sales.getByRole("button", { name: "Сохранить" }).click();
  await expect(sales.getByTestId("extension-form")).toContainText("Сохранено");

  // Контакт со сделкой
  const phone = randomPhone();
  await sales.goto(`${CRM}/deals?p=corporate`);
  await sales.getByTestId("deal-new").click();
  const form = sales.getByTestId("deal-form");
  await form.getByLabel("Название сделки").fill("Звонки: тимбилдинг");
  await form.getByLabel("Имя или название").fill("Ирина Звонкова");
  await form.getByLabel("Рабочий телефон").fill(`+7${phone}`);
  await form.getByLabel(/Есть согласие на обработку/).check();
  await sales.getByRole("button", { name: "Создать сделку" }).click();
  await expect(sales.getByTestId("deal-title")).toHaveText("Звонки: тимбилдинг");

  // Без секрета события не принимаются
  expect((await event(request, { callId: "x", event: "ringing", direction: "inbound", phone: `+7${phone}` }, "wrong")).status()).toBe(404);

  // Входящий: звонит → плашка с именем → разговор → в истории «Входящий звонок, 2 мин»
  const c1 = `e2e-${Date.now()}-1`;
  expect((await event(request, { callId: c1, event: "ringing", direction: "inbound", phone: `+7${phone}` })).status()).toBe(200);
  await sales.reload();
  await expect(sales.getByTestId("live-calls")).toContainText("Ирина Звонкова");
  await event(request, { callId: c1, event: "answered", direction: "inbound", phone: `+7${phone}`, extension: ext });
  await event(request, { callId: c1, event: "ended", direction: "inbound", phone: `+7${phone}`, extension: ext, durationSec: 125, recordingRef: "rec-1" });
  await sales.getByRole("link", { name: "Ирина Звонкова" }).first().click();
  await expect(sales.getByTestId("contact-history")).toContainText("Входящий звонок, 2 мин");

  // Пропущенный — задача «Перезвонить» ответственному
  const c2 = `e2e-${Date.now()}-2`;
  await event(request, { callId: c2, event: "ringing", direction: "inbound", phone: `8${phone}` });
  await event(request, { callId: c2, event: "missed", direction: "inbound", phone: `8${phone}` });
  await sales.goto(`${CRM}/tasks`);
  await expect(sales.locator("main")).toContainText("Перезвонить: Ирина Звонкова");

  // Звонок из карточки: оператору уходит команда соединить внутренний номер с клиентом
  await sales.goto(`${CRM}/contacts?q=${phone.slice(-4)}`);
  await sales.getByRole("link", { name: "Ирина Звонкова" }).click();
  await sales.getByTestId("call-contact").click();
  await expect(sales.getByTestId("call-started")).toBeVisible();
  const log = await readFile(TELEPHONY_FILE, "utf8");
  expect(log).toContain(`"extension":"${ext}"`);
  expect(log).toContain(`"phoneLast4":"${phone.slice(-4)}"`);
  expect(log).not.toContain(phone);

  // Неизвестный номер → «Создать контакт и сделку», номер берётся из звонка
  const unknown = randomPhone();
  const c3 = `e2e-${Date.now()}-3`;
  await event(request, { callId: c3, event: "ringing", direction: "inbound", phone: `+7${unknown}` });
  await event(request, { callId: c3, event: "missed", direction: "inbound", phone: `+7${unknown}` });
  await sales.goto(`${CRM}/calls`);
  await sales.getByTestId("calls-table").locator("tr", { hasText: unknown.slice(-2) }).getByRole("link", { name: "Создать контакт и сделку" }).first().click();
  await expect(sales.getByTestId("from-call")).toBeVisible();
  await form.getByLabel("Название сделки").fill("Звонки: новый клиент");
  await form.getByLabel("Имя или название").fill("Новый звонивший");
  await form.getByLabel(/Есть согласие на обработку/).check();
  await sales.getByRole("button", { name: "Создать сделку" }).click();
  await expect(sales.getByTestId("deal-title")).toHaveText("Звонки: новый клиент");
  expect(sqlValue(`SELECT phone_last4 FROM crm_contacts WHERE name = 'Новый звонивший' ORDER BY created_at DESC LIMIT 1`)).toBe(unknown.slice(-4));
  expect(sqlValue(`SELECT count(*) FROM crm_calls WHERE provider_call_id = '${c3}' AND contact_id IS NOT NULL`)).toBe("1");
});
