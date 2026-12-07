import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";
import { call, login, mskLocal, newConfirmedOrder, publishedBath, randomPhone, sqlValue, staffIp, staffWith2FA } from "./helpers";

/**
 * Вёрстка на телефоне, планшете и компьютере (ТЗ: 360–1440 px без поломок):
 * на каждой странице нет горизонтальной прокрутки всей страницы. Широкие таблицы прокручиваются внутри своего блока.
 */
const WIDTHS = [360, 768, 1440];

async function overflow(page: Page) {
  return page.evaluate(() => {
    const W = document.documentElement.clientWidth;
    const over = document.documentElement.scrollWidth - W;
    const bad: string[] = [];
    if (over > 1) {
      for (const el of Array.from(document.body.querySelectorAll("*"))) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.right <= W + 1) continue;
        let p = el.parentElement;
        let inside = false;
        while (p && p !== document.body) {
          if (/(auto|scroll|hidden|clip)/.test(getComputedStyle(p).overflowX)) {
            inside = true;
            break;
          }
          p = p.parentElement;
        }
        if (!inside) bad.push(`${el.tagName.toLowerCase()}.${String((el as HTMLElement).className).split(" ").slice(0, 4).join(".")} → ${Math.round(r.right)}px`);
      }
    }
    return { over, bad: bad.slice(-3) };
  });
}

async function check(page: Page, paths: string[], problems: string[]) {
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of paths) {
      const res = await page.goto(path);
      if (!res || res.status() >= 400) {
        problems.push(`${width}px ${path}: HTTP ${res?.status()}`);
        continue;
      }
      const o = await overflow(page);
      if (o.over > 1) problems.push(`${width}px ${path}: шире экрана на ${o.over}px — ${o.bad.join("; ")}`);
    }
  }
}

test.describe("Вёрстка 360–1440 px", () => {
  test("фото для списков отдаются уменьшенными; черновик не кэшируется общими кэшами", async ({ browser }) => {
    test.setTimeout(150_000);
    const { id: bathId, owner } = await publishedBath(browser, `Баня-фото ${Date.now()}`, "198.51.100.222");
    const photoId = sqlValue(`SELECT id FROM media_files WHERE bath_id = '${bathId}' AND kind = 'bath_photo' LIMIT 1`);
    const guest = await (await browser.newContext()).newPage();
    const full = await guest.request.get(`/api/media/${photoId}`);
    const small = await guest.request.get(`/api/media/${photoId}?w=320`);
    expect(small.status()).toBe(200);
    expect(small.headers()["content-type"]).toBe("image/webp");
    expect(small.headers()["cache-control"]).toContain("public");
    const meta = await sharp(await small.body()).metadata();
    expect(meta.width).toBe(320);
    expect((await small.body()).length).toBeLessThan((await full.body()).length);
    // Необычная ширина — оригинал
    expect((await sharp(await (await guest.request.get(`/api/media/${photoId}?w=333`)).body()).metadata()).width).toBe(900);
    // Фото черновика видит только владелец, и без общего кэша
    const draft = await call(owner, "POST", "/api/owner/baths", { title: "Черновик фото", type: "barrel" });
    const buffer = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#123456" } }).jpeg().toBuffer();
    const up = await owner.request.post("/api/media", { headers: { origin: "http://localhost:3100" }, multipart: { kind: "bath_photo", bathId: draft.data.id as string, file: { name: "d.jpg", mimeType: "image/jpeg", buffer } } });
    const draftPhoto = ((await up.json()) as { id: string }).id;
    expect((await guest.request.get(`/api/media/${draftPhoto}?w=320`)).status()).toBe(404);
    expect((await owner.request.get(`/api/media/${draftPhoto}?w=320`)).headers()["cache-control"]).toContain("no-store");
  });

  test("все экраны без горизонтальной прокрутки", async ({ browser }) => {
    test.setTimeout(600_000);
    const { id: bathId, owner } = await publishedBath(browser, `Баня-вёрстка ${Date.now()}`, "198.51.100.220");
    const clientCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.221" } });
    const client = await clientCtx.newPage();
    await login(client, randomPhone());
    await expect(client).toHaveURL(/\/account$/);
    const orderId = await newConfirmedOrder(client, owner, bathId, 30);
    expect((await call(owner, "POST", "/api/driver/onboard", { name: "Водитель Вёрстки", legalForm: "self_employed", inn: "500100732259", city: "Истра", radiusKm: 50, hasBE: false, experienceYears: 2, rules: true })).status).toBe(201);
    expect((await call(owner, "POST", "/api/driver/vehicles", { kind: "car", brand: "Лада", model: "Ларгус", year: 2020, plate: "А001АА77", towbar: true, maxTrailerKg: 1000, osagoUntil: "2027-06-01" })).status).toBe(201);
    const adminCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": staffIp() } });
    const admin = await adminCtx.newPage();
    await staffWith2FA(admin, "admin");

    const q = `addr=Истра&lat=55.9196&lng=36.8642&from=${mskLocal(31, 12)}&to=${mskLocal(32, 12)}`;
    const problems: string[] = [];
    await check(
      client,
      ["/", `/search?${q}`, `/baths/${bathId}?${q}`, `/checkout?bath=${bathId}&${q}`, "/kak-eto-rabotaet", "/voprosy", "/vladeltsam", "/gidy", "/gidy/kak-vybrat-mobilnuyu-banyu", "/arenda-bani", "/arenda-bani/istra", "/legal/terms", "/account", "/account/orders", `/account/orders/${orderId}`, "/account/referral"],
      problems,
    );
    await check(
      owner,
      ["/owner", "/owner/orders", `/owner/orders/${orderId}`, "/owner/baths", `/owner/baths/${bathId}`, "/owner/calendar", "/owner/extras", "/owner/reviews", "/owner/payouts", "/owner/services", "/owner/demand", "/owner/referral", "/owner/referral/print", "/driver", "/driver/trips", "/driver/calendar", "/driver/vehicles", "/driver/profile", "/driver/payouts", "/driver/referral"],
      problems,
    );
    await check(admin, ["/admin", "/admin/moderation", "/admin/drivers", "/admin/orders", "/admin/funnel", "/admin/disputes", "/admin/reviews", "/admin/payouts", "/admin/users", "/admin/leads", "/admin/audit"], problems);
    const guest = await (await browser.newContext()).newPage();
    await check(guest, ["/login"], problems);
    expect(problems).toEqual([]);
  });
});
