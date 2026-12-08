/**
 * Снимки экранов демо-сайта для сверки с прототипами (CI: после сквозных тестов, демо-данные уже загружены).
 *   BASE_URL=http://localhost:3100 SMS_FILE_PATH=/tmp/gvidon-demo-sms.log OUT=/tmp/screens tsx scripts/screens.ts
 * Входит под демо-аккаунтами по коду из SMS-файла и снимает страницы целиком: 1440 px и 390 px.
 */
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { chromium, type Browser, type Page } from "@playwright/test";
import { prisma } from "@gvidon/db";

const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const SMS = process.env.SMS_FILE_PATH ?? "/tmp/gvidon-demo-sms.log";
const OUT = process.env.OUT ?? "/tmp/screens";
mkdirSync(OUT, { recursive: true });

function msk(daysAhead: number, hour: number): string {
  const d = new Date(Date.now() + 3 * 3_600_000 + daysAhead * 86_400_000);
  return `${d.toISOString().slice(0, 10)}T${String(hour).padStart(2, "0")}:00`;
}

async function lastCode(phone: string): Promise<string> {
  for (let i = 0; i < 40; i++) {
    let raw = "";
    try {
      raw = readFileSync(SMS, "utf8");
    } catch {
      // файл SMS появляется с первым отправленным кодом — ждём
    }
    const lines = raw.trim().split("\n").filter(Boolean).map((l) => JSON.parse(l) as { phone: string; text: string });
    const code = lines.filter((l) => l.phone === `+7${phone}`).at(-1)?.text.match(/\b(\d{6})\b/)?.[1];
    if (code) return code;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`no code for ${phone}`);
}

async function loginAs(browser: Browser, phone: string, ip: string): Promise<Page> {
  const ctx = await browser.newContext({ baseURL: BASE, viewport: { width: 1440, height: 900 }, extraHTTPHeaders: { "x-forwarded-for": ip } });
  const page = await ctx.newPage();
  await page.goto("/login");
  await page.getByLabel("Телефон").fill(phone);
  await page.getByRole("button", { name: "Получить код" }).click();
  await page.getByLabel("Код из SMS").fill(await lastCode(phone));
  await page.getByRole("button", { name: "Войти" }).click();
  await page.waitForURL(/\/account/);
  return page;
}

async function shoot(page: Page, name: string, path: string, mobile = false) {
  for (const [w, suffix] of mobile ? ([[1440, ""], [390, "-m"]] as const) : ([[1440, ""]] as const)) {
    await page.setViewportSize({ width: w, height: 900 });
    const r = await page.goto(path, { waitUntil: "networkidle" }).catch(() => null);
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(OUT, `${name}${suffix}.png`), fullPage: true });
    console.info(`${name}${suffix}: ${r?.status() ?? "?"} ${path}`);
  }
}

async function main() {
  const browser = await chromium.launch();
  const bath = await prisma.bath.findFirst({ where: { status: "published", title: { contains: "Сказка" } }, select: { id: true } });
  const order = await prisma.order.findFirst({ where: { client: { phone: "+79000000002" }, status: "confirmed" }, select: { id: true } });
  const ownerBath = await prisma.bath.findFirst({ where: { owner: { phone: "+79000000001" } }, select: { id: true } });
  const q = `addr=${encodeURIComponent("Истра, Московская обл.")}&lat=55.91670&lng=36.86000&from=${msk(10, 12)}&to=${msk(11, 14)}`;

  const guest = await (await browser.newContext({ baseURL: BASE, viewport: { width: 1440, height: 900 } })).newPage();
  await shoot(guest, "01-main", "/", true);
  await shoot(guest, "02-search", `/search?${q}`, true);
  if (bath) await shoot(guest, "03-bath", `/baths/${bath.id}?${q}`, true);
  if (bath) await shoot(guest, "04-checkout", `/checkout?bath=${bath.id}&${q}`);
  await shoot(guest, "05-gift", "/sertifikaty", true);
  await shoot(guest, "06-corp", "/korporativy");

  const client = await loginAs(browser, "9000000002", "198.51.100.250");
  if (bath) await shoot(client, "04b-checkout-pay", `/checkout?bath=${bath.id}&${q}&step=3`);
  for (const [n, p] of [["07-client-orders", "/account/orders"], ["07b-client-profile", "/account"], ["07c-client-certs", "/account/certificates"], ["07d-client-ref", "/account/referral"]] as const) await shoot(client, n, p, true);
  if (order) await shoot(client, "07e-client-order", `/account/orders/${order.id}`, true);

  const owner = await loginAs(browser, "9000000001", "198.51.100.251");
  for (const [n, p] of [
    ["08-owner", "/owner"],
    ["08b-owner-baths", "/owner/baths"],
    ["08c-owner-calendar", "/owner/calendar"],
    ["08d-owner-orders", "/owner/orders"],
    ["08e-owner-payouts", "/owner/payouts"],
    ["08f-owner-reviews", "/owner/reviews"],
    ["08g-owner-services", "/owner/services"],
    ["08h-owner-ref", "/owner/referral"],
    ["08i-owner-delivery", "/owner/delivery"],
    ["08j-owner-brand", "/owner/brand"],
    ["08k-owner-chats", "/owner/chats"],
  ] as const)
    await shoot(owner, n, p, true);
  if (ownerBath) await shoot(owner, "08l-owner-bath-edit", `/owner/baths/${ownerBath.id}`);

  const driver = await loginAs(browser, "9000000003", "198.51.100.252");
  for (const [n, p] of [["09-driver", "/driver"], ["09b-driver-trips", "/driver/trips"], ["09c-driver-calendar", "/driver/calendar"], ["09d-driver-payouts", "/driver/payouts"], ["09e-driver-profile", "/driver/profile"]] as const) await shoot(driver, n, p, true);

  const master = await loginAs(browser, "9000000006", "198.51.100.253").catch(() => null);
  if (master) for (const [n, p] of [["10-master", "/master"], ["10b-master-requests", "/master/requests"]] as const) await shoot(master, n, p, true);

  await browser.close();
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
