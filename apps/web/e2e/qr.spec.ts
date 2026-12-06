import { expect, test } from "@playwright/test";
import { becomeOwner } from "./helpers";

test.describe("QR-материалы для приглашений", () => {
  test("табличка, визитки, наклейка и сторис с реферальной ссылкой", async ({ browser }) => {
    const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.170" } });
    const page = await ctx.newPage();
    await becomeOwner(page);
    await page.goto("/owner/referral");
    const link = (await page.getByTestId("referral-link").textContent())!.trim();
    await page.getByTestId("qr-print-link").click();
    await expect(page).toHaveURL(/\/owner\/referral\/print$/);

    const preview = page.getByTestId("qr-preview");
    await expect(preview.locator("img")).toHaveCount(1);
    await expect(preview).toContainText(link.replace(/^https?:\/\//, ""));
    expect(await preview.locator("img").evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true);

    await page.getByTestId("qr-cards").click();
    await expect(preview.getByTestId("qr-card")).toHaveCount(10);
    await page.getByTestId("qr-sticker").click();
    await expect(preview).toContainText("Баня приедет к вам");

    await page.getByTestId("qr-story").click();
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Скачать PNG" }).click()]);
    expect(download.suggestedFilename()).toBe("tsar-gvidon-story.png");
    const path = await download.path();
    const { readFile } = await import("node:fs/promises");
    const png = await readFile(path);
    expect(png.subarray(1, 4).toString()).toBe("PNG");
    expect(png.readUInt32BE(16)).toBe(1080);
    expect(png.readUInt32BE(20)).toBe(1920);
  });
});
