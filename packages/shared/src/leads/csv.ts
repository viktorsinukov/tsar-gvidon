/**
 * Разбор CSV базы владельцев: телефон, имя, город, источник, ссылка.
 * Разделитель — запятая или точка с запятой (Excel в России сохраняет с «;»), кавычки по RFC 4180.
 */
import { normalizeRuPhone } from "../contacts/phone";

export interface LeadRow {
  phone: string;
  name: string | null;
  city: string | null;
  source: string | null;
  link: string | null;
}

export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, "");
  const firstLine = src.split(/\r?\n/, 1)[0] ?? "";
  const sep = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === sep) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some((c) => c.trim())) rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim())) rows.push(row);
  return rows;
}

const HEADERS: Record<string, keyof LeadRow> = {
  phone: "phone",
  телефон: "phone",
  тел: "phone",
  name: "name",
  имя: "name",
  city: "city",
  город: "city",
  source: "source",
  источник: "source",
  link: "link",
  ссылка: "link",
};

const clean = (v: string | undefined, max: number) => {
  // eslint-disable-next-line no-control-regex -- вырезаем управляющие символы из импортируемых полей
  const t = (v ?? "").trim().replace(/[\u0000-\u001f]/g, " ").slice(0, max);
  return t || null;
};

/** Строки CSV → лиды. Без заголовка — порядок колонок: телефон, имя, город, источник, ссылка. Битые номера — в счётчик ошибок. */
export function parseLeads(text: string, limit = 5000): { rows: LeadRow[]; invalid: number; truncated: boolean } {
  const table = parseCsv(text);
  if (table.length === 0) return { rows: [], invalid: 0, truncated: false };
  const header = table[0]!.map((h) => HEADERS[h.trim().toLowerCase()]);
  const hasHeader = header.includes("phone");
  const cols: (keyof LeadRow | undefined)[] = hasHeader ? header : ["phone", "name", "city", "source", "link"];
  const body = hasHeader ? table.slice(1) : table;
  const rows: LeadRow[] = [];
  const seen = new Set<string>();
  let invalid = 0;
  for (const r of body.slice(0, limit)) {
    const get = (k: keyof LeadRow) => r[cols.indexOf(k)];
    const phone = normalizeRuPhone(get("phone") ?? "");
    if (!phone) {
      invalid++;
      continue;
    }
    if (seen.has(phone)) continue;
    seen.add(phone);
    const link = clean(get("link"), 500);
    rows.push({ phone, name: clean(get("name"), 120), city: clean(get("city"), 80), source: clean(get("source"), 60), link: link && /^https?:\/\//i.test(link) ? link : null });
  }
  return { rows, invalid, truncated: body.length > limit };
}
