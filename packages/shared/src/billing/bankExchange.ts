/**
 * Выплаты партнёрам через свой банк: файл платёжных поручений в формате «1С: Клиент-банк» (1CClientBankExchange 1.03).
 * Его принимает любой банк для юрлиц: бухгалтер загружает файл в интернет-банк, проверяет и подписывает.
 * Чистые правила — без сети и базы.
 */

export interface BankParty {
  name: string; // «ООО "Царь Гвидон"» или ФИО / наименование получателя
  inn: string;
  kpp?: string;
  account: string; // расчётный счёт, 20 цифр
  bik: string; // 9 цифр
  bank: string;
  corr?: string; // корр. счёт банка, 20 цифр (для получателя банк подставит по БИК, если пусто)
}

export interface PayOrder {
  number: number;
  date: Date;
  kop: number;
  to: BankParty;
  purpose: string;
}

const digits = (s: string) => s.replace(/\D/g, "");

/** Контрольная сумма расчётного счёта по БИК (ЦБ РФ, положение 579-П). */
export function accountMatchesBik(account: string, bik: string): boolean {
  const a = digits(account);
  const b = digits(bik);
  if (a.length !== 20 || b.length !== 9) return false;
  const key = b.slice(-3) + a; // для счетов в кредитных организациях
  const w = [7, 1, 3];
  let sum = 0;
  for (let i = 0; i < key.length; i++) sum += (Number(key[i]) * w[i % 3]!) % 10;
  return sum % 10 === 0;
}

/** Проверка ИНН по контрольным цифрам (10 — организация, 12 — ИП и физлицо). */
export function innValid(inn: string): boolean {
  const s = digits(inn);
  const d = (i: number) => Number(s[i]);
  const ctl = (weights: number[]) => (weights.reduce((acc, wt, i) => acc + wt * d(i), 0) % 11) % 10;
  if (s.length === 10) return ctl([2, 4, 10, 3, 5, 9, 4, 6, 8]) === d(9);
  if (s.length === 12) return ctl([7, 2, 4, 10, 3, 5, 9, 4, 6, 8]) === d(10) && ctl([3, 7, 2, 4, 10, 3, 5, 9, 4, 6, 8]) === d(11);
  return false;
}

/** Что не так с реквизитами получателя (пусто — можно платить). */
export function partyProblems(p: BankParty): string[] {
  const out: string[] = [];
  if (!p.name.trim()) out.push("нет наименования получателя");
  if (!innValid(p.inn)) out.push("ИНН не проходит проверку");
  if (digits(p.bik).length !== 9) out.push("БИК — 9 цифр");
  if (digits(p.account).length !== 20) out.push("расчётный счёт — 20 цифр");
  else if (!accountMatchesBik(p.account, p.bik)) out.push("счёт не сходится с БИК (контрольная цифра)");
  return out;
}

const d2 = (n: number) => String(n).padStart(2, "0");
/** Дата по Москве в формате ДД.ММ.ГГГГ. */
function ruDate(d: Date): string {
  const m = new Date(d.getTime() + 3 * 3600_000);
  return `${d2(m.getUTCDate())}.${d2(m.getUTCMonth() + 1)}.${m.getUTCFullYear()}`;
}
function ruTime(d: Date): string {
  const m = new Date(d.getTime() + 3 * 3600_000);
  return `${d2(m.getUTCHours())}:${d2(m.getUTCMinutes())}:${d2(m.getUTCSeconds())}`;
}
const amount = (kop: number) => `${Math.floor(kop / 100)}.${d2(kop % 100)}`;
// В формате нет экранирования: перевод строки или «=» в значении ломают файл
const clean = (s: string) => s.replace(/[\r\n=]+/g, " ").trim();

export function bankExchangeFile(payer: BankParty, orders: PayOrder[], now: Date = new Date()): string {
  const first = orders.reduce((m, o) => (o.date < m ? o.date : m), orders[0]?.date ?? now);
  const last = orders.reduce((m, o) => (o.date > m ? o.date : m), orders[0]?.date ?? now);
  const L: string[] = [
    "1CClientBankExchange",
    "ВерсияФормата=1.03",
    "Кодировка=Windows",
    `Отправитель=${clean(payer.name)}`,
    "Получатель=",
    `ДатаСоздания=${ruDate(now)}`,
    `ВремяСоздания=${ruTime(now)}`,
    `ДатаНачала=${ruDate(first)}`,
    `ДатаКонца=${ruDate(last)}`,
    `РасчСчет=${digits(payer.account)}`,
    "Документ=Платежное поручение",
  ];
  for (const o of orders) {
    L.push(
      "СекцияДокумент=Платежное поручение",
      `Номер=${o.number}`,
      `Дата=${ruDate(o.date)}`,
      `Сумма=${amount(o.kop)}`,
      `ПлательщикСчет=${digits(payer.account)}`,
      `Плательщик=ИНН ${digits(payer.inn)} ${clean(payer.name)}`,
      `ПлательщикИНН=${digits(payer.inn)}`,
      `ПлательщикКПП=${digits(payer.kpp ?? "")}`,
      `Плательщик1=${clean(payer.name)}`,
      `ПлательщикРасчСчет=${digits(payer.account)}`,
      `ПлательщикБанк1=${clean(payer.bank)}`,
      `ПлательщикБИК=${digits(payer.bik)}`,
      `ПлательщикКорсчет=${digits(payer.corr ?? "")}`,
      `ПолучательСчет=${digits(o.to.account)}`,
      `Получатель=ИНН ${digits(o.to.inn)} ${clean(o.to.name)}`,
      `ПолучательИНН=${digits(o.to.inn)}`,
      `ПолучательКПП=${digits(o.to.kpp ?? "")}`,
      `Получатель1=${clean(o.to.name)}`,
      `ПолучательРасчСчет=${digits(o.to.account)}`,
      `ПолучательБанк1=${clean(o.to.bank)}`,
      `ПолучательБИК=${digits(o.to.bik)}`,
      `ПолучательКорсчет=${digits(o.to.corr ?? "")}`,
      "ВидОплаты=01",
      "Очередность=5",
      `НазначениеПлатежа=${clean(o.purpose).slice(0, 210)}`,
      "КонецДокумента",
    );
  }
  L.push("КонецФайла");
  return L.join("\r\n") + "\r\n";
}

/** Строка → Windows-1251 (кириллица, «№», кавычки-ёлочки). Чего нет в кодировке — «?». */
export function toCp1251(s: string): Uint8Array {
  const out = new Uint8Array(s.length);
  const extra: Record<string, number> = { Ё: 0xa8, ё: 0xb8, "№": 0xb9, "«": 0xab, "»": 0xbb, "—": 0x97, "–": 0x96, " ": 0xa0 };
  let n = 0;
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    if (c < 0x80) out[n++] = c;
    else if (c >= 0x410 && c <= 0x44f) out[n++] = c - 0x410 + 0xc0;
    else if (extra[ch] !== undefined) out[n++] = extra[ch]!;
    else out[n++] = 0x3f;
  }
  return out.slice(0, n);
}
