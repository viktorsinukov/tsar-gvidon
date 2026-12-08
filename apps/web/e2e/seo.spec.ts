import { expect, test } from "@playwright/test";
import { publishedBath } from "./helpers";

test.describe("SEO: описания, канонические адреса, разметка, превью", () => {
  test("карточка бани, главная, город, поиск, карта сайта и llms.txt", async ({ browser, request }) => {
    test.setTimeout(120_000);
    const title = `SEO-баня ${Date.now()}`;
    const { id, ctx } = await publishedBath(browser, title, "198.51.100.235");
    const page = await browser.newPage();

    // Карточка бани: одна каноническая страница, описание, превью с фото, разметка товара с ценой
    await page.goto(`/baths/${id}?addr=Истра&lat=55.9196&lng=36.8642`);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new RegExp(`/baths/${id}$`));
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /в аренду с доставкой/);
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", /\/api\/media\/|\/img\/og\.jpg/);
    const ld = (await page.locator('script[type="application/ld+json"]').allTextContents()).map((t) => JSON.parse(t) as Record<string, unknown>);
    const product = ld.find((d) => d["@type"] === "Product") as { name: string; offers: { priceCurrency: string; lowPrice: number } } | undefined;
    expect(product?.name).toBe(title);
    expect(product?.offers.priceCurrency).toBe("RUB");
    expect(product?.offers.lowPrice).toBeGreaterThan(0);

    // Главная: своё описание без «по всей России», канонический адрес, разметка организации, превью
    await page.goto("/");
    await expect(page.locator('link[rel="canonical"]')).toHaveCount(1);
    await expect(page.locator('meta[name="description"]')).not.toHaveAttribute("content", /по всей России/);
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", /\/img\/og\.jpg$/);
    expect((await page.locator('script[type="application/ld+json"]').allTextContents()).some((t) => t.includes('"Organization"'))).toBe(true);

    // Город: услуга и «хлебные крошки»
    await page.goto("/arenda-bani/istra");
    const cityLd = (await page.locator('script[type="application/ld+json"]').allTextContents()).join(" ");
    expect(cityLd).toContain('"Service"');
    expect(cityLd).toContain('"BreadcrumbList"');

    // Поиск: не индексируется, но ссылки открыты; заголовок H1 есть
    await page.goto("/search?addr=Истра&lat=55.9196&lng=36.8642");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Свободные бани: Истра");

    // Карта сайта и описание для ИИ-поисковиков
    const sitemap = await (await request.get("/sitemap.xml")).text();
    for (const p of ["/sertifikaty", "/korporativy", "/kontakty", `/baths/${id}`]) expect(sitemap).toContain(p);
    const llms = await request.get("/llms.txt");
    expect(llms.status()).toBe(200);
    expect(await llms.text()).toContain("# Царь Гвидон");
    await page.close();
    await ctx.close();
  });
});
