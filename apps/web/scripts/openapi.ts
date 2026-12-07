/**
 * Документация API (OpenAPI 3.1) из кода маршрутов: пути, методы, доступ, описания и схемы тел запросов (zod → JSON Schema).
 *   pnpm --filter @gvidon/web openapi           — обновить docs/api/openapi.json и docs/api/README.md
 *   pnpm --filter @gvidon/web openapi --check   — CI: упасть, если документация отстала от кода
 * Схема тела берётся из объявлений `const X = z…;` файла маршрута и вычисляется в изолированном контексте.
 */
import { readdirSync, readFileSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { z } from "zod";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const API = join(ROOT, "src", "app", "api");
const OUT = join(ROOT, "..", "..", "docs", "api");
const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (name === "route.ts") out.push(p);
  }
  return out;
}

/** Объявления верхнего уровня `const имя = …;` с учётом скобок и строк. */
function topConsts(src: string): { name: string; expr: string }[] {
  const out: { name: string; expr: string }[] = [];
  const re = /^const (\w+)(?::[^=]+)? = /gm;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    let depth = 0;
    let quote: string | null = null;
    let i = m.index + m[0].length;
    for (; i < src.length; i++) {
      const c = src[i]!;
      if (quote) {
        if (c === "\\") i++;
        else if (c === quote) quote = null;
      } else if (c === '"' || c === "'" || c === "`") quote = c;
      else if ("([{".includes(c)) depth++;
      else if (")]}".includes(c)) depth--;
      else if (c === ";" && depth === 0) break;
    }
    out.push({ name: m[1]!, expr: src.slice(m.index + m[0].length, i) });
  }
  return out;
}

/** Тело функции-обработчика метода. */
function handlerBody(src: string, method: string): string | null {
  const start = src.search(new RegExp(`export (?:async )?function ${method}\\b`));
  if (start < 0) return null;
  const open = src.indexOf("{", src.indexOf(")", start));
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}" && --depth === 0) return src.slice(open, i + 1);
  }
  return null;
}

function docComment(src: string, method: string): string {
  const idx = src.search(new RegExp(`export (?:async )?function ${method}\\b`));
  const before = src.slice(0, idx);
  const m = /\/\*\*([\s\S]*?)\*\/\s*$/.exec(before);
  return m ? m[1]!.replace(/^\s*\* ?/gm, "").replace(/\s+/g, " ").trim() : "";
}

function access(body: string, src: string, path: string): string {
  const staff = /requireStaff\([^,)]*(?:,\s*\[([^\]]*)\])?\)/.exec(body);
  if (staff) return `сотрудник с 2FA из разрешённой сети${staff[1] ? ` (${staff[1].replace(/"/g, "")} или admin)` : ""}`;
  if (/handleSecondFactor\(/.test(body)) return "сотрудник после входа, до ввода кода 2FA";
  if (/requireOwner\(/.test(body)) return "владелец";
  if (/requireDriver\(/.test(body)) return "водитель";
  if (/currentSession\(/.test(body)) return "вошедший пользователь";
  if (path.startsWith("/api/cron")) return "секрет CRON_SECRET (Authorization: Bearer)";
  if (/webhookAuthorized/.test(body)) return "секрет вебхука Telegram";
  if (/icalTokenValid/.test(body)) return "секретная ссылка";
  return /currentSession|requireStaff/.test(src) ? "вошедший пользователь" : "открыто";
}

const sandboxGlobals = { z, Date, Number, Math, RegExp, String, Object, Array, BigInt };

function schemaFor(src: string, body: string): unknown {
  if (/formData\(\)/.test(body)) return { multipart: true };
  const used = /parseJson\(req,\s*(\w+)\)/.exec(body)?.[1];
  if (!used) return null;
  const ctx: Record<string, unknown> = { ...sandboxGlobals };
  for (const c of topConsts(src)) {
    try {
      ctx[c.name] = runInNewContext(`(${c.expr})`, ctx, { timeout: 200 });
    } catch {
      /* константа зависит от импорта — пропускаем */
    }
  }
  const schema = ctx[used];
  if (!(schema instanceof z.ZodType)) return { description: "схема не вычисляется статически — см. код маршрута" };
  return z.toJSONSchema(schema, { unrepresentable: "any" });
}

function statuses(body: string): number[] {
  const set = new Set<number>([...body.matchAll(/status:\s*(\d{3})/g)].map((m) => Number(m[1])));
  if (/actResponse|tripResponse|breachResponse/.test(body)) for (const s of [200, 401, 403, 404, 409]) set.add(s);
  if (/parseJson/.test(body)) set.add(422);
  if (![...set].some((s) => s >= 200 && s < 300)) set.add(200);
  return [...set].sort();
}

interface Op {
  method: string;
  path: string;
  access: string;
  summary: string;
  schema: unknown;
  statuses: number[];
}

const ops: Op[] = [];
for (const file of walk(API)) {
  const src = readFileSync(file, "utf8");
  const path = "/api/" + relative(API, dirname(file)).replace(/\\/g, "/").replace(/\[(\w+)\]/g, "{$1}");
  for (const method of METHODS) {
    const body = handlerBody(src, method);
    if (!body) continue;
    ops.push({ method, path, access: access(body, src, path), summary: docComment(src, method), schema: schemaFor(src, body), statuses: statuses(body) });
  }
}

const REASON: Record<number, string> = { 200: "Готово", 201: "Создано", 400: "Неверный запрос", 401: "Нужен вход", 403: "Нет прав", 404: "Не найдено (или нет доступа)", 409: "Конфликт состояния", 410: "Срок истёк", 411: "Нужна длина тела", 413: "Слишком большой файл", 415: "Неверный тип", 422: "Ошибка в данных", 428: "Нужно согласие", 429: "Слишком часто" };

const spec = {
  openapi: "3.1.0",
  info: {
    title: "Царь Гвидон — API",
    version: "1.0.0",
    description:
      "Внутренний API сайта и будущих приложений. Сессия — cookie __Host-gv_session (httpOnly), изменяющие запросы принимаются только с Origin сайта. Ответы не кэшируются. Документ создаётся из кода: pnpm --filter @gvidon/web openapi.",
  },
  paths: Object.fromEntries(
    [...new Set(ops.map((o) => o.path))].map((p) => [
      p,
      Object.fromEntries(
        ops
          .filter((o) => o.path === p)
          .map((o) => {
            const schema = o.schema as { multipart?: boolean } | null;
            return [
              o.method.toLowerCase(),
              {
                summary: o.summary || undefined,
                description: `Доступ: ${o.access}.`,
                parameters: [...p.matchAll(/\{(\w+)\}/g)].map((m) => ({ name: m[1], in: "path", required: true, schema: { type: "string" } })),
                ...(schema
                  ? { requestBody: { required: true, content: schema.multipart ? { "multipart/form-data": { schema: { type: "object", description: "Файл и поля формы — см. описание" } } } : { "application/json": { schema } } } }
                  : {}),
                responses: Object.fromEntries(o.statuses.map((s) => [String(s), { description: REASON[s] ?? "" }])),
              },
            ];
          }),
      ),
    ]),
  ),
};

const json = JSON.stringify(spec, null, 2) + "\n";
const md = [
  "# API «Царь Гвидон»",
  "",
  "Создаётся из кода: `pnpm --filter @gvidon/web openapi`. Полная спецификация со схемами запросов — [openapi.json](openapi.json) (OpenAPI 3.1).",
  "",
  "Сессия — cookie `__Host-gv_session`; изменяющие запросы — только с Origin сайта; ошибки — `{ \"error\": \"код\" }`; чужие объекты — 404.",
  "",
  `Всего операций: **${ops.length}**.`,
  "",
  "| Метод | Путь | Доступ | Что делает |",
  "|---|---|---|---|",
  ...ops.map((o) => `| ${o.method} | \`${o.path}\` | ${o.access} | ${(o.summary || "—").replace(/\|/g, "\\|")} |`),
  "",
].join("\n");

if (process.argv.includes("--check")) {
  const same = (f: string, v: string) => {
    try {
      return readFileSync(join(OUT, f), "utf8") === v;
    } catch {
      return false;
    }
  };
  if (!same("openapi.json", json) || !same("README.md", md)) {
    console.error("Документация API устарела: выполните pnpm --filter @gvidon/web openapi и закоммитьте docs/api.");
    process.exit(1);
  }
  console.log(`Документация API актуальна: ${ops.length} операций.`);
  process.exit(0);
}
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, "openapi.json"), json);
writeFileSync(join(OUT, "README.md"), md);
console.log(`Записано: docs/api — ${ops.length} операций.`);
