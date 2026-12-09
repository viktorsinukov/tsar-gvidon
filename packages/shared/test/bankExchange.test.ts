import { test } from "node:test";
import assert from "node:assert/strict";
import { accountMatchesBik, bankExchangeFile, innValid, partyProblems, toCp1251 } from "../src/billing/bankExchange";

// Реквизиты из открытых примеров ЦБ: БИК ПАО Сбербанк 044525225, счёт с верной контрольной цифрой
const SBER = { bik: "044525225", account: "40702810938000000001" };

test("контрольная цифра счёта по БИК", () => {
  // счёт, подобранный так, чтобы контрольная сумма сошлась
  const base = "4070281093800000000";
  const good = [..."0123456789"].map((x) => base + x).find((a) => accountMatchesBik(a, SBER.bik));
  assert.ok(good, "для 19-значного начала есть верная последняя цифра");
  assert.equal(accountMatchesBik(good!.slice(0, 19) + String((Number(good!.slice(-1)) + 1) % 10), SBER.bik), false);
  assert.equal(accountMatchesBik("123", SBER.bik), false);
});

test("ИНН: организация и ИП", () => {
  assert.ok(innValid("7707083893")); // ПАО Сбербанк
  assert.ok(innValid("500100732259")); // пример 12-значного из справочника ФНС
  assert.ok(!innValid("7707083894"));
  assert.ok(!innValid("12345"));
});

test("проблемы с реквизитами получателя", () => {
  const p = { name: "ИП Иванов И.И.", inn: "500100732259", account: "40802810000000000000", bik: "044525225", bank: "ПАО Сбербанк" };
  const probs = partyProblems(p);
  assert.ok(probs.every((x) => !x.startsWith("ИНН")));
  assert.ok(partyProblems({ ...p, inn: "1" }).some((x) => x.startsWith("ИНН")));
  assert.ok(partyProblems({ ...p, bik: "12" }).some((x) => x.startsWith("БИК")));
});

test("файл 1С: Клиент-банк", () => {
  const payer = { name: 'ООО "Царь Гвидон"', inn: "7707083893", kpp: "773601001", account: "40702810938000000001", bik: "044525225", bank: "ПАО Сбербанк", corr: "30101810400000000225" };
  const to = { name: "ИП Иванов\nИ.И.", inn: "500100732259", account: "40802810000000000000", bik: "044525225", bank: "ПАО Сбербанк" };
  const f = bankExchangeFile(payer, [{ number: 7, date: new Date("2026-12-15T09:00:00Z"), kop: 1234567, to, purpose: "Выплата за 01.12–14.12.2026 по оферте. Без НДС" }], new Date("2026-12-15T09:00:00Z"));
  assert.ok(f.startsWith("1CClientBankExchange\r\nВерсияФормата=1.03\r\n"));
  assert.ok(f.includes("\r\nСумма=12345.67\r\n"));
  assert.ok(f.includes("\r\nДата=15.12.2026\r\n"));
  assert.ok(f.includes("\r\nПолучатель1=ИП Иванов И.И.\r\n"), "перевод строки в имени не ломает файл");
  assert.ok(f.includes("\r\nОчередность=5\r\n"));
  assert.ok(f.trimEnd().endsWith("КонецФайла"));
  assert.equal((f.match(/СекцияДокумент=/g) ?? []).length, 1);
});

test("Windows-1251", () => {
  assert.deepEqual([...toCp1251("Аяё№ A")], [0xc0, 0xff, 0xb8, 0xb9, 0x20, 0x41]);
  assert.deepEqual([...toCp1251("€")], [0x3f]);
});
