import { expect, test, type Page } from "@playwright/test";
import { mskLocal, sqlValue } from "./helpers";

/**
 * Автоматическая проверка доступности публичных страниц (WCAG 2.1 AA, то, что ловится машиной):
 * у полей есть подписи, у кнопок и ссылок — имена, у картинок — alt, один заголовок h1, нет повторяющихся id,
 * есть ссылка «Перейти к содержимому» и видимый фокус. Остальное — ручная проверка с экранным диктором.
 */
async function audit(page: Page) {
  return page.evaluate(() => {
    const problems: string[] = [];
    const visible = (el: Element) => {
      const r = (el as HTMLElement).getBoundingClientRect();
      const st = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && st.visibility !== "hidden" && st.display !== "none";
    };
    const name = (el: Element) => {
      const aria = el.getAttribute("aria-label")?.trim();
      if (aria) return aria;
      const by = el.getAttribute("aria-labelledby");
      if (by) return by.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? "").join(" ").trim();
      const id = el.getAttribute("id");
      if (id) {
        const l = document.querySelector(`label[for="${CSS.escape(id)}"]`);
        if (l?.textContent?.trim()) return l.textContent.trim();
      }
      const wrap = el.closest("label");
      if (wrap?.textContent?.trim()) return wrap.textContent.trim();
      return (el.getAttribute("title") ?? (el as HTMLElement).innerText ?? el.textContent ?? "").trim() || (el.querySelector("img[alt]")?.getAttribute("alt") ?? "").trim();
    };
    const short = (el: Element) => el.outerHTML.replace(/\s+/g, " ").slice(0, 140);

    for (const el of document.querySelectorAll("input:not([type=hidden]), select, textarea")) {
      if (!visible(el)) continue;
      const n = name(el) || (el.getAttribute("placeholder") ? "" : "");
      if (!n) problems.push(`поле без подписи: ${short(el)}`);
    }
    for (const el of document.querySelectorAll("button, a[href], [role=button], [role=tab], [role=radio]")) {
      if (!visible(el)) continue;
      if (!name(el)) problems.push(`элемент без имени: ${short(el)}`);
    }
    for (const el of document.querySelectorAll("img")) if (!el.hasAttribute("alt")) problems.push(`картинка без alt: ${short(el)}`);
    const h1 = [...document.querySelectorAll("h1")].length;
    if (h1 !== 1) problems.push(`заголовков h1: ${h1} (нужен один)`);
    const ids = new Map<string, number>();
    for (const el of document.querySelectorAll("[id]")) ids.set(el.id, (ids.get(el.id) ?? 0) + 1);
    for (const [id, n] of ids) if (n > 1) problems.push(`повторяется id="${id}" (${n} раз)`);
    if (document.documentElement.lang !== "ru") problems.push("нет lang=ru");
    if (!document.querySelector('a[href="#content"]')) problems.push("нет ссылки «Перейти к содержимому»");
    return problems;
  });
}

test.describe("Доступность публичных страниц (WCAG 2.1 AA, автоматическая часть)", () => {
  test("подписи полей, имена кнопок, alt, один h1, фокус с клавиатуры", async ({ page }) => {
    test.setTimeout(120_000);
    const q = `addr=${encodeURIComponent("Истра, Московская обл.")}&lat=55.9196&lng=36.8642&from=${mskLocal(10, 12)}&to=${mskLocal(11, 14)}`;
    const bath = sqlValue(`SELECT id FROM baths WHERE status = 'published' ORDER BY created_at LIMIT 1`);
    const pages = ["/", `/search?${q}`, "/sertifikaty", "/korporativy", "/login", "/become-owner", "/kontakty", ...(bath ? [`/baths/${bath}?${q}`] : [])];
    const report: string[] = [];
    for (const p of pages) {
      await page.goto(p);
      await page.waitForLoadState("networkidle");
      for (const problem of await audit(page)) report.push(`${p.split("?")[0]} — ${problem}`);
    }
    expect(report, report.join("\n")).toEqual([]);

    // Клавиатура: первый Tab — «Перейти к содержимому», видимый фокус, Enter переводит фокус к содержимому
    await page.goto("/sertifikaty");
    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: "Перейти к содержимому" });
    await expect(skip).toBeFocused();
    expect(await skip.evaluate((el) => getComputedStyle(el).outlineStyle)).not.toBe("none");
    await page.keyboard.press("Enter");
    await expect(page.locator("#content")).toBeFocused();
  });
});
