/**
 * Карта кнопок (ТЗ: «каждая кнопка работает»): экран → кнопка → действие → какой сквозной тест её нажимает.
 *   pnpm --filter @gvidon/web button-map           — обновить docs/qa/button-map.md
 *   pnpm --filter @gvidon/web button-map --check   — CI: упасть, если есть кнопка без теста (кроме списка исключений)
 * Разбор без компилятора: открывающие теги <Button>/<button> с учётом вложенных {…} и строк.
 */
import { readFileSync, readdirSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(ROOT, "src");
const E2E = join(ROOT, "e2e");
const OUT = join(ROOT, "..", "..", "docs", "qa", "button-map.md");

/** Кнопки, которые сквозной тест нажать не может или которые проверены иначе — с причиной. */
/** Кнопки с текстом из переменной: какие тексты бывают на самом деле. */
const DYNAMIC: Record<string, string[]> = {
  "{approveLabel}": ["Допустить водителя", "Транспорт проверен"],
  "{submitLabel}": ["Подтвердить"],
  "{k.title}": ["qr-sign", "qr-cards", "qr-sticker", "qr-story"],
  "{c.name}": ["Звенигород"],
  "{s.label}": ["Правила и видео", "Что внутри"],
  "…: меньше": ["Пакет: меньше"],
  "…: больше": ["Пакет: больше"],
  "{t}": ["Веники в подарок", "Без подарка"],
  "{LABELS[r]??r}": ["Владелец бани"],
  "… из 5": ["4 из 5"],
  "Перейти на « » Приоритет / Старт": ["Перейти на «Приоритет»"],
  "{fmt(v)}": ["3 ч"],
  "{t.label}": ["Банщик", "★ Фирменные"],
  "{name}": ["СБП"],
  "{rub(v)}": ["10 000 ₽"],
  "{c.label}": ["Огонь и еда", "Вода и охлаждение"],
  "км": ["21 км", "50 км"],
  "{l}": ["−50 %", "другой адрес (к дому)", "на стоянку"],
  "{label}": ["Наёмные водители"],
  "{v}": ["Веники в подарок к следующему заказу", "Скидка 10 % на следующий заказ"],
  "Обновить предложение · … / Отправить предложение · …": ["Отправить предложение", "Обновить предложение"],
  "🎁 Списать бонусы — на балансе · бонусы за друзей, вывести нельзя — только оплатить заказ": ["🎁 Списать бонусы"],
};

const EXEMPT: Record<string, string> = {
  "⌖": "Геолокация браузера — в безголовом браузере недоступна; адрес вводится вручную в тестах",
  "Распечатать": "Печать системным диалогом; макеты проверяются в qr.spec",
  "Копировать": "Буфер обмена; ссылка проверяется по тексту",
  "Скопировано": "Состояние кнопки «Копировать»",
  "Включить уведомления": "Нужен push-сервис браузера; подписка проверяется через API в push.spec",
  "Выключить уведомления": "Нужен push-сервис браузера; отписка проверяется через API в push.spec",
  "Определить моё местоположение": "Геолокация браузера — в безголовом браузере недоступна; адрес вводится вручную в тестах",
};

interface Item {
  file: string;
  route: string;
  label: string;
  testid: string | null;
  action: string;
  tests: string[];
}

function walk(dir: string, ext: RegExp, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, ext, out);
    else if (ext.test(name)) out.push(p);
  }
  return out;
}

/** Конец открывающего тега: пропускаем {…} (с вложенностью) и строки. */
function tagEnd(s: string, from: number): number {
  let depth = 0;
  let quote: string | null = null;
  for (let i = from; i < s.length; i++) {
    const c = s[i]!;
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = null;
    } else if (c === '"' || c === "'" || c === "`") quote = c;
    else if (c === "{") depth++;
    else if (c === "}") depth--;
    else if (c === ">" && depth === 0) return i;
  }
  return -1;
}

function attr(tag: string, name: string): string | null {
  const m = new RegExp(`${name}=(?:"([^"]*)"|\\{\`([^\`]*)\`\\}|\\{"([^"]*)"\\})`).exec(tag);
  if (!m) return null;
  if (m[2] !== undefined) {
    // Шаблон: строки внутри ${…} — варианты текста, остальное — как есть
    const inner = [...m[2].matchAll(/\$\{([^}]*)\}/g)].flatMap((x) => ruStrings(x[1]!));
    const base = m[2].replace(/\$\{[^}]*\}/g, "…");
    return inner.length ? `${inner.join(" / ")} ${base}` : base;
  }
  return m[1] ?? m[3] ?? null;
}

/** Строковые литералы с кириллицей внутри выражения (тексты кнопок, а не классы). */
function ruStrings(expr: string): string[] {
  return [...expr.matchAll(/"([^"]*[А-Яа-яЁё][^"]*)"|`([^`]*[А-Яа-яЁё][^`]*)`/g)].map((m) => (m[1] ?? m[2]!).replace(/\$\{[^}]*\}/g, "…").trim());
}

/** Текст кнопки: статичный текст + строки из {…}; выражение без строк — «{имя}» (см. DYNAMIC). */
function labelOf(children: string): string {
  const parts: string[] = [];
  let plain = "";
  let dyn = "";
  for (let i = 0; i < children.length; i++) {
    if (children[i] !== "{") {
      plain += children[i];
      continue;
    }
    let depth = 0;
    let j = i;
    for (; j < children.length; j++) {
      if (children[j] === "{") depth++;
      else if (children[j] === "}" && --depth === 0) break;
    }
    const expr = children.slice(i, j + 1);
    // Строки внутри вложенной разметки — атрибуты (aria-label значка), не текст кнопки
    const strs = expr.includes("<") ? [] : ruStrings(expr);
    if (strs.length) parts.push(strs.join(" / "));
    else if (!dyn) dyn = expr.replace(/\s/g, "");
    plain += " ";
    i = j;
  }
  const text = plain.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  return [text, ...parts].filter(Boolean).join(" ").trim() || dyn;
}

function routeOf(file: string): string {
  const rel = relative(SRC, file).replace(/\\/g, "/");
  if (!rel.startsWith("app/")) return `компонент ${rel.replace(/^components\//, "")}`;
  const r = rel.replace(/^app/, "").replace(/\/[^/]+\.tsx$/, "").replace(/\/\([^)]+\)/g, "") || "/";
  return r;
}

function actionOf(tag: string): string {
  const onClick = /onClick=\{([\s\S]*?)\}\s*(?:[a-zA-Z-]+=|$)/.exec(tag)?.[1] ?? "";
  const call = /api(?:<[^>]*>)?\(\s*`([^`]+)`\s*,\s*"(\w+)"/.exec(onClick) ?? /api(?:<[^>]*>)?\(\s*"([^"]+)"\s*,\s*"(\w+)"/.exec(onClick);
  if (call) return `${call[2]} ${call[1]!.replace(/\$\{[^}]+\}/g, ":id")}`;
  if (/type="submit"/.test(tag)) return "отправка формы";
  if (/window\.print/.test(onClick)) return "печать";
  if (/set\w+\(/.test(onClick)) return "открыть / переключить на экране";
  if (/void (\w+)\(/.test(onClick)) return `обработчик ${/void (\w+)\(/.exec(onClick)![1]}`;
  if (/(\w+)\(/.test(onClick)) return `обработчик ${/(\w+)\(/.exec(onClick)![1]}`;
  return "—";
}

function collect(): Item[] {
  const specs = walk(E2E, /\.spec\.ts$/).map((f) => ({ name: relative(E2E, f), text: readFileSync(f, "utf8") }));
  const items: Item[] = [];
  for (const file of walk(SRC, /\.tsx$/).filter((f) => !f.endsWith("components/ui.tsx"))) {
    const s = readFileSync(file, "utf8");
    const re = /<(Button|button)\b/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(s))) {
      const end = tagEnd(s, m.index + m[0].length);
      if (end < 0) continue;
      const tag = s.slice(m.index, end + 1);
      const close = s.indexOf(`</${m[1]}>`, end);
      const label = (attr(tag, "aria-label") ?? labelOf(close > 0 ? s.slice(end + 1, close) : "")).replace(/\$\{[^}]+\}/g, "…").trim();
      const testid = attr(tag, "data-testid");
      const keys = [label, ...label.split(/ \/ |…/).map((x) => x.trim()), ...(DYNAMIC[label] ?? []), testid?.split("…")[0]].filter((k): k is string => !!k && k.trim().length > 2);
      // Ключ должен стоять в начале строки или регулярного выражения в тесте: name: "Нет", /^4\. Правила/, getByTestId("qr-…
      const quoted = (k: string) => [`"${k}`, `'${k}`, `\`${k}`, `/${k}`, `/^${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`];
      const tests = specs.filter((sp) => keys.some((k) => quoted(k).some((q) => sp.text.includes(q)))).map((sp) => sp.name);
      items.push({ file: relative(SRC, file).replace(/\\/g, "/"), route: routeOf(file), label: label || "(без текста)", testid, action: actionOf(tag), tests: [...new Set(tests)] });
    }
  }
  return items.sort((a, b) => a.route.localeCompare(b.route) || a.label.localeCompare(b.label));
}

function exemptReason(label: string): string | null {
  for (const [k, v] of Object.entries(EXEMPT)) if (label === k || label.startsWith(`${k} `) || label.includes(k)) return v;
  return null;
}

const items = collect();
const uncovered = items.filter((i) => i.tests.length === 0 && !exemptReason(i.label));
const covered = items.filter((i) => i.tests.length > 0).length;

if (process.argv.includes("--check")) {
  if (uncovered.length) {
    console.error(`Кнопки без сквозного теста (${uncovered.length}):`);
    for (const u of uncovered) console.error(`  ${u.route} — «${u.label}» (${u.file})`);
    process.exit(1);
  }
  console.log(`Карта кнопок: ${items.length} кнопок, с тестом ${covered}, исключений ${items.length - covered}.`);
  process.exit(0);
}

const esc = (v: string) => v.replace(/\|/g, "\\|");
const lines = [
  "# Карта кнопок и сценариев",
  "",
  "Создаётся автоматически: `pnpm --filter @gvidon/web button-map`. В CI проверяется, что у каждой кнопки есть сквозной тест (`--check`).",
  "",
  `Всего кнопок: **${items.length}**, нажимаются в тестах: **${covered}**, исключения с причиной: **${items.length - covered - uncovered.length}**, без теста: **${uncovered.length}**.`,
  "",
  "| Экран | Кнопка | Что делает | Тест |",
  "|---|---|---|---|",
  ...items.map((i) => `| ${esc(i.route)} | ${esc(i.label)} | ${esc(i.action)} | ${i.tests.length ? i.tests.join(", ") : esc(exemptReason(i.label) ?? "**нет теста**")} |`),
  "",
];
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, lines.join("\n"));
console.log(`Записано: ${relative(process.cwd(), OUT)} — ${items.length} кнопок, без теста ${uncovered.length}.`);
