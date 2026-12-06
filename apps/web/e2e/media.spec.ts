import { expect, test, type Page } from "@playwright/test";
import { login, randomPhone } from "./helpers";

/** Загрузка из браузера, как это делает форма. kind/bathId/файл задаются тестом. */
async function upload(page: Page, opts: { kind: string; bathId?: string; make: "png" | "fake-jpg" | "big" }) {
  return page.evaluate(async ({ kind, bathId, make }) => {
    let blob: Blob;
    let name = "photo.png";
    if (make === "png") {
      const c = document.createElement("canvas");
      c.width = 640;
      c.height = 480;
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = "#15263b";
      ctx.fillRect(0, 0, 640, 480);
      ctx.fillStyle = "#c9962f";
      ctx.fillRect(100, 100, 200, 120);
      blob = await new Promise<Blob>((res) => c.toBlob((b) => res(b!), "image/png"));
    } else if (make === "fake-jpg") {
      blob = new Blob(["<html><script>alert(1)</script></html>"], { type: "image/jpeg" });
      name = "photo.jpg";
    } else {
      blob = new Blob([new Uint8Array(11 * 1024 * 1024)], { type: "image/png" });
    }
    const fd = new FormData();
    fd.set("kind", kind);
    if (bathId) fd.set("bathId", bathId);
    fd.set("file", blob, name);
    const r = await fetch("/api/media", { method: "POST", body: fd });
    return { status: r.status, body: (await r.json().catch(() => ({}))) as { url?: string; width?: number; error?: string } };
  }, opts);
}

test.describe("Файлы в закрытом хранилище", () => {
  test("фото загружается, перекодируется в WebP и доступно только владельцу", async ({ page, browser }) => {
    await login(page, randomPhone());
    await expect(page).toHaveURL(/\/account$/);

    const up = await upload(page, { kind: "avatar", make: "png" });
    expect(up.status).toBe(201);
    expect(up.body.width).toBe(640);
    const url = up.body.url as string;
    expect(url).toMatch(/^\/api\/media\/[0-9a-f-]{36}$/);

    const mine = await page.request.get(url);
    expect(mine.status()).toBe(200);
    expect(mine.headers()["content-type"]).toBe("image/webp");
    expect(mine.headers()["cache-control"]).toContain("no-store");
    expect(mine.headers()["x-content-type-options"]).toBe("nosniff");
    const bytes = await mine.body();
    expect(bytes.subarray(0, 4).toString("latin1")).toBe("RIFF");
    expect(bytes.subarray(8, 12).toString("latin1")).toBe("WEBP");

    // Другой пользователь и аноним файл не видят
    const other = await browser.newContext();
    const otherPage = await other.newPage();
    expect((await otherPage.request.get(url)).status()).toBe(404);
    await login(otherPage, randomPhone());
    await expect(otherPage).toHaveURL(/\/account$/);
    expect((await otherPage.request.get(url)).status()).toBe(404);
    await other.close();
  });

  test("подделка под картинку и слишком большой файл отклоняются", async ({ page }) => {
    await login(page, randomPhone());
    await expect(page).toHaveURL(/\/account$/);
    expect((await upload(page, { kind: "avatar", make: "fake-jpg" })).status).toBe(415);
    expect((await upload(page, { kind: "avatar", make: "big" })).status).toBe(413);
  });

  test("нельзя загрузить фото к чужой бане", async ({ page }) => {
    await login(page, randomPhone());
    await expect(page).toHaveURL(/\/account$/);
    const r = await upload(page, { kind: "bath_photo", bathId: "00000000-0000-4000-8000-000000000000", make: "png" });
    expect(r.status).toBe(403);
  });

  test("без входа загрузка невозможна; кривой id — 404", async ({ page, request }) => {
    await page.goto("/");
    expect((await upload(page, { kind: "avatar", make: "png" })).status).toBe(401);
    expect((await request.get("/api/media/not-a-uuid")).status()).toBe(404);
    expect((await request.get("/api/media/00000000-0000-4000-8000-000000000000")).status()).toBe(404);
  });
});
