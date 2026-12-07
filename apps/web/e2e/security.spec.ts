import { expect, test } from "@playwright/test";

test.describe("Безопасность", () => {
  test("демо-страница с кодами закрыта вне демо-режима", async ({ page, request }) => {
    expect((await request.get("/demo")).status()).toBe(404);
    await page.goto("/");
    await expect(page.getByTestId("demo-banner")).toHaveCount(0);
  });

  test("заголовки безопасности на страницах", async ({ request }) => {
    const res = await request.get("/");
    const h = res.headers();
    expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(h["content-security-policy"]).toMatch(/script-src 'self' 'nonce-[A-Za-z0-9+/=]+' 'strict-dynamic'/);
    expect(h["content-security-policy"]).not.toContain("unsafe-eval");
    expect(h["strict-transport-security"]).toContain("max-age=63072000");
    expect(h["x-frame-options"]).toBe("DENY");
    expect(h["x-content-type-options"]).toBe("nosniff");
    expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(h["x-powered-by"]).toBeUndefined();
  });

  test("nonce меняется от запроса к запросу", async ({ request }) => {
    const a = (await request.get("/")).headers()["content-security-policy"];
    const b = (await request.get("/")).headers()["content-security-policy"];
    expect(a).not.toEqual(b);
  });

  test("страница работает под CSP: нет нарушений и ошибок в консоли", async ({ page }) => {
    const problems: string[] = [];
    page.on("console", (m) => {
      if (m.type() === "error") problems.push(m.text());
    });
    page.on("pageerror", (e) => problems.push(e.message));
    await page.goto("/login");
    await page.getByLabel("Телефон").fill("9001234567");
    await expect(page.getByRole("button", { name: "Получить код" })).toBeEnabled();
    expect(problems).toEqual([]);
  });

  test("CSRF: изменяющий запрос с чужого сайта отклоняется", async ({ request }) => {
    const noOrigin = await request.post("/api/auth/request-code", { data: { phone: "9001234567" } });
    expect(noOrigin.status()).toBe(403);
    const evil = await request.post("/api/auth/request-code", {
      data: { phone: "9001234567" },
      headers: { origin: "https://evil.example" },
    });
    expect(evil.status()).toBe(403);
  });

  test("API проверяет тело запроса", async ({ request, baseURL }) => {
    const origin = baseURL as string;
    const extra = await request.post("/api/auth/request-code", {
      data: { phone: "9001234567", admin: true },
      headers: { origin },
    });
    expect(extra.status()).toBe(422);
    const notJson = await request.post("/api/auth/request-code", {
      data: "phone=9001234567",
      headers: { origin, "content-type": "application/x-www-form-urlencoded" },
    });
    expect(notJson.status()).toBe(415);
    const badCode = await request.post("/api/auth/verify", {
      data: { phone: "9001234567", code: "12ab56" },
      headers: { origin },
    });
    expect(badCode.status()).toBe(422);
  });

  test("закрытые разделы без входа недоступны", async ({ page, request }) => {
    expect((await request.get("/api/me")).status()).toBe(401);
    await page.goto("/account");
    await expect(page).toHaveURL(/\/login$/);
  });

  test("ответы API не кэшируются", async ({ request }) => {
    const res = await request.get("/api/me");
    expect(res.headers()["cache-control"]).toContain("no-store");
  });

  test("частые запросы к входу с одного адреса ограничиваются (429 и Retry-After), другой адрес не страдает", async ({ browser }) => {
    const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "203.0.113.200" } });
    const page = await ctx.newPage();
    await page.goto("/");
    const results = await page.evaluate(async () => {
      const out: { status: number; retry: string | null }[] = [];
      for (let i = 0; i < 45; i++) {
        const r = await fetch("/api/auth/logout", { method: "POST" });
        out.push({ status: r.status, retry: r.headers.get("retry-after") });
      }
      return out;
    });
    expect(results.slice(0, 40).every((r) => r.status === 200)).toBe(true);
    const limited = results.filter((r) => r.status === 429);
    expect(limited.length).toBe(5);
    expect(Number(limited[0]!.retry)).toBeGreaterThan(0);

    const other = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "203.0.113.201" } });
    const p2 = await other.newPage();
    await p2.goto("/");
    expect(await p2.evaluate(async () => (await fetch("/api/auth/logout", { method: "POST" })).status)).toBe(200);
  });
});
