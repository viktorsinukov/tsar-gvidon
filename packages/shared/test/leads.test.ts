import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCsv, parseLeads } from "../src/leads/csv";

test("CSV: «;» из Excel, кавычки, переносы внутри поля, BOM", () => {
  const rows = parseCsv('﻿телефон;имя;город\r\n"+7 (916) 123-45-67";"Иван ""Баня"" Петров";Истра\r\n89161234568;"Пётр\nс переносом";Клин\r\n');
  assert.deepEqual(rows, [
    ["телефон", "имя", "город"],
    ["+7 (916) 123-45-67", 'Иван "Баня" Петров', "Истра"],
    ["89161234568", "Пётр\nс переносом", "Клин"],
  ]);
});

test("лиды: нормализация номера, дубли, битые номера, ссылки только http(s)", () => {
  const r = parseLeads("phone,name,city,source,link\n+79161234567,Иван,Истра,avito,https://avito.ru/x\n8 916 123-45-67,Дубль,,,\n12345,Битый,,,\n+79160000001,,Клин,,javascript:alert(1)\n");
  assert.equal(r.invalid, 1);
  assert.equal(r.rows.length, 2);
  assert.deepEqual(r.rows[0], { phone: "+79161234567", name: "Иван", city: "Истра", source: "avito", link: "https://avito.ru/x" });
  assert.equal(r.rows[1]!.link, null);
});

test("лиды без заголовка и с лимитом", () => {
  const r = parseLeads("+79161234567;Иван\n+79161234568;Пётр\n+79161234569;Сергей", 2);
  assert.equal(r.rows.length, 2);
  assert.equal(r.truncated, true);
  assert.equal(r.rows[1]!.name, "Пётр");
});
