import { expect, test } from "@playwright/test";
import { acceptSignup, lastCode, randomPhone } from "./helpers";

test.describe("Публичные тексты: как это работает, вопросы, владельцам, гиды", () => {
  test("на главной логотип и иллюстрация с царём у бани загружаются", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("link", { name: "Царь Гвидон — на главную" }).first()).toBeVisible();
    const hero = page.getByTestId("hero-image");
    await expect(hero).toBeVisible();
    await expect(hero).toHaveAttribute("alt", /бани-бочки/);
    expect(await hero.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
    // Блоки прототипа «1. Главная» на месте
    for (const h of ["Баня приедет к вам", "Как это работает", "Почему через нас спокойнее", "Баня в подарок", "Несколько бань на праздник", "Вопросы и ответы", "Сдаёте баню или чан?"]) {
      await expect(page.getByRole("heading", { name: h })).toBeVisible();
    }
    await page.getByText("Когда вернётся залог?").click();
    await expect(page.getByText(/В течение суток после того, как владелец заберёт баню/)).toBeVisible();
    // Вкладка «Самовывоз» меняет подписи и ищет без адреса
    await page.getByRole("radio", { name: "Самовывоз" }).click();
    await expect(page.getByLabel("Заберу")).toBeVisible();
    await page.getByRole("radio", { name: "С доставкой" }).click();
    await expect(page.getByLabel("Куда привезти")).toBeVisible();
    await page.getByRole("radio", { name: "Самовывоз" }).click();
    await page.getByRole("button", { name: "Найти баню" }).click();
    await expect(page).toHaveURL(/\/search\?.*self=1/);
  });

  test("страницы открываются без ошибок, FAQ размечен для поисковиков, ссылки ведут куда надо", async ({ page }) => {
    const errors: string[] = [];
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });

    await page.goto("/kak-eto-rabotaet");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Как это работает");
    await expect(page.getByTestId("how-steps").locator("li")).toHaveCount(5);
    await expect(page.getByText("в течение 10 минут")).toBeVisible();

    await page.goto("/voprosy");
    await expect(page.getByTestId("faq-clients").locator("details")).toHaveCount(9);
    await page.getByText("Можно ли отменить заказ?").click();
    await expect(page.getByText(/Больше чем за 12 часов до доставки — бесплатно/)).toBeVisible();
    await page.getByText("Есть ли бонусы?").click();
    await expect(page.getByText(/один раз начислим 300\s₽; отписаться можно в профиле/)).toBeVisible();
    const ld = JSON.parse((await page.locator('script[type="application/ld+json"]').first().textContent())!) as { "@type": string; mainEntity: unknown[] };
    expect(ld["@type"]).toBe("FAQPage");
    expect(ld.mainEntity.length).toBe(16);

    await page.goto("/gidy");
    await expect(page.getByTestId("guides").locator("li")).toHaveCount(4);
    await page.getByRole("link", { name: /Как подготовить участок/ }).click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("подготовить участок");
    const article = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent())!) as { "@type": string };
    expect(article["@type"]).toBe("Article");

    const sitemap = await (await page.request.get("/sitemap.xml")).text();
    for (const p of ["/kak-eto-rabotaet", "/voprosy", "/vladeltsam", "/gidy/banya-s-detmi"]) expect(sitemap).toContain(p);
    expect(errors).toEqual([]);
    expect((await page.goto("/gidy/net-takogo"))?.status()).toBe(404);
  });

  test("гость со страницы для владельцев попадает на подключение после входа", async ({ browser }) => {
    const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.140" } });
    const page = await ctx.newPage();
    await page.goto("/vladeltsam");
    await expect(page.getByTestId("tariffs")).toContainText("15 %");
    await expect(page.getByTestId("tariffs")).toContainText("5 000 ₽ в месяц");
    await expect(page.getByTestId("delivery-commission")).toContainText("С доставки — 10 %, кто бы ни вёз");
    await page.getByTestId("owner-cta").click();
    await expect(page).toHaveURL(/\/login\?next=%2Fbecome-owner|\/login\?next=\/become-owner/);
    const phone = randomPhone();
    await page.getByLabel("Телефон").fill(phone);
    await page.getByRole("button", { name: "Получить код" }).click();
    await page.getByLabel("Код из SMS").fill(await lastCode(phone));
    await acceptSignup(page);
    await page.getByRole("button", { name: "Войти" }).click();
    await expect(page).toHaveURL(/\/become-owner$/);
  });
});
