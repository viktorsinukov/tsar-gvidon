import "server-only";
import { readFile } from "node:fs/promises";
import { prisma } from "@gvidon/db";
import { decryptFieldText, totpAt } from "@gvidon/shared/server";
import { env } from "./env";
import { keyring } from "./keyring";

/** Демо-показ: включён только переменной DEMO_MODE=1 на localhost или в GitHub Codespaces. */
export function demoMode(): boolean {
  return env().DEMO_MODE === "1";
}

export const DEMO_ACCOUNTS = [
  { phone: "9000000001", role: "Владелец бань (Подмосковье)", hint: "кабинет владельца: заявки, бани, календарь, выплаты" },
  { phone: "9000000005", role: "Владелица бань (юг и Казань)", hint: "вторая владелица — для поиска в других городах" },
  { phone: "9000000002", role: "Клиент", hint: "заказы, чат, акты, бонусы" },
  { phone: "9000000003", role: "Водитель", hint: "лента рейсов, транспорт, выплаты" },
  { phone: "9000000004", role: "Администратор", hint: "админка; код 2FA — на этой странице" },
  { phone: "9000000009", role: "Владелец бань (Красногорск, Химки)", hint: "тариф «Приоритет», рейсы через водителей портала" },
  { phone: "9000000006", role: "Банщик Андрей Соколов", hint: "заявки рядом, предложение уже отправлено, выезд с отзывом и начислением" },
  { phone: "9000000007", role: "Банщица Ирина Волкова", hint: "предложение по заявке Анны" },
  { phone: "9000000008", role: "Банщик Михаил Жаров", hint: "новая заявка без предложения — можно отправить цену" },
  { phone: "9000000010", role: "Водитель Андрей Пахомов", hint: "рейсы на неделе, лист погрузки, календарь маршрутов" },
  { phone: "9000000011", role: "Водитель на проверке", hint: "документы и машина ждут модератора" },
  { phone: "9000000012", role: "Клиент Мария", hint: "новая заявка с банщиком, отменённый заказ, отзыв о мастере" },
] as const;

/** Последние SMS из файла (в демо они никуда не уходят). */
export async function recentSms(limit = 30): Promise<{ phone: string; text: string; at: string }[]> {
  const text = await readFile(env().SMS_FILE_PATH, "utf8").catch(() => "");
  return text
    .trim()
    .split("\n")
    .filter(Boolean)
    .slice(-limit)
    .reverse()
    .map((l) => JSON.parse(l) as { phone: string; text: string; at: string });
}

/** Текущий код 2FA демо-администратора (секрет создан при заполнении демо-данных). */
export async function demoAdminTotp(): Promise<string | null> {
  const u = await prisma.user.findUnique({ where: { phone: "+79000000004" }, select: { id: true, secondFactor: { select: { secretEnc: true } } } });
  if (!u?.secondFactor) return null;
  return totpAt(decryptFieldText(keyring(), u.secondFactor.secretEnc, `staff_totp:${u.id}`), new Date());
}
