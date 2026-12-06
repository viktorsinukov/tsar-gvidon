import { readFile } from "node:fs/promises";
import { expect, type Page } from "@playwright/test";
import { SMS_FILE } from "../playwright.config";

/** Уникальный тестовый номер +79XXXXXXXXX. */
export function randomPhone(): string {
  return "9" + Math.floor(100_000_000 + Math.random() * 899_999_999).toString();
}

/** Последний код, «отправленный» на номер (тестовый SMS-адаптер пишет в файл). */
export async function lastCode(phone10: string): Promise<string> {
  const normalized = "+7" + phone10;
  for (let i = 0; i < 20; i++) {
    const text = await readFile(SMS_FILE, "utf8").catch(() => "");
    const lines = text.trim().split("\n").filter(Boolean).map((l) => JSON.parse(l) as { phone: string; text: string });
    const mine = lines.filter((l) => l.phone === normalized).at(-1);
    const code = mine?.text.match(/\b(\d{6})\b/)?.[1];
    if (code) return code;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`no SMS for ${normalized}`);
}

export async function login(page: Page, phone10: string, opts: { consent?: boolean } = {}) {
  await page.goto("/login");
  await page.getByLabel("Телефон").fill(phone10);
  await page.getByRole("button", { name: "Получить код" }).click();
  await expect(page.getByLabel("Код из SMS")).toBeVisible();
  await page.getByLabel("Код из SMS").fill(await lastCode(phone10));
  if (opts.consent !== false) await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Войти" }).click();
}
