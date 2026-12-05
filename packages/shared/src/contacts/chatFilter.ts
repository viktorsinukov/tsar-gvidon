/**
 * Фильтр контактов в чате (ТЗ 1, 10): до открытия телефонов скрываем номера,
 * ссылки, e-mail и ники мессенджеров. Работает на сервере до сохранения сообщения.
 * Фильтр сознательно «жадный»: лучше скрыть лишнее, чем пропустить контакт.
 */

export const CHAT_PLACEHOLDER = "[контакт скрыт]";

// В JS \b понимает только латиницу, поэтому границы слов задаём через \p{L}.
const B = "(?<![\\p{L}\\p{N}])";
const E = "(?![\\p{L}\\p{N}])";

const PATTERNS: readonly RegExp[] = [
  // e-mail
  /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/giu,
  // ссылки и домены, включая t.me, wa.me, vk.com
  /(?:https?:\/\/|www\.)\S+/giu,
  new RegExp(`${B}[\\p{L}\\p{N}-]+\\.(?:ru|рф|com|net|org|me|su|io|app|online|site|info|pro|biz)${E}(?:\\/\\S*)?`, "giu"),
  // @ник
  /(?<![\p{L}\p{N}])@[\p{L}\p{N}_.]{3,}/gu,
  // номера: 10+ цифр с разделителями (пробелы, точки, дефисы, скобки)
  /(?:\+?\d[\s().-]*){10,}/g,
];

const MESSENGER_WORDS = new RegExp(`${B}(?:телеграм\\p{L}*|телег\\p{L}*|tg|telegram|whats\\s?app|ватсап\\p{L}*|вотсап\\p{L}*|вацап\\p{L}*|вайбер\\p{L}*|viber|макс\\s?мессенджер)${E}\\s*[:\\-]?\\s*\\S*`, "giu");

/** Цифры, записанные словами, — частый обход фильтра («восемь девятьсот …»). */
const DIGIT_WORDS = new RegExp(`(?:${B}(?:ноль|один|одна|два|две|три|четыре|пять|шесть|семь|восемь|девять|девятьсот)${E}[\\s,.-]*){7,}`, "giu");

export interface FilterResult {
  text: string;
  filtered: boolean;
}

export function filterContacts(text: string): FilterResult {
  let out = text;
  for (const re of [...PATTERNS, MESSENGER_WORDS, DIGIT_WORDS]) {
    out = out.replace(re, CHAT_PLACEHOLDER);
  }
  out = out.replace(new RegExp(`(?:${escapeRe(CHAT_PLACEHOLDER)}\\s*){2,}`, "g"), CHAT_PLACEHOLDER + " ");
  out = out.trimEnd();
  return { text: out, filtered: out !== text.trimEnd() };
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
