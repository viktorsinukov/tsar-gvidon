/**
 * Тарифы и платные услуги владельца (ТЗ 4.1). Цены — копейки, значения по умолчанию из настроек админки.
 * Абонплаты списываются из выплат.
 */
import type { Kopecks } from "../money/money";

export const TARIFF_INFO = {
  start: { title: "Старт", commission: "15 %", fee: 0, features: ["3-й уровень в выдаче", "Без абонплаты"] },
  priority: { title: "Приоритет", commission: "10 %", fee: 500_000, features: ["2-й уровень в выдаче", "Абонплата 5 000 ₽ в месяц"] },
  brand: { title: "Бренд «Царь Гвидон»", commission: "7 %", fee: 0, features: ["1-й уровень в выдаче", "Фирменные допы", "Брендирование бани — по договору"] },
} as const;

export const SERVICES = {
  show_extras: { title: "Показ допов в выдаче", price: 200_000, period: "month", hint: "В том числе «чан в дополнение ко всем баням»" },
  push: { title: "Пуши клиентам", price: 100_000, period: "month", hint: "Напоминания о ваших банях постоянным клиентам" },
  demand: { title: "Анализ спроса", price: 200_000, period: "month", hint: "Какие даты и районы ищут чаще" },
  breach_pickup: { title: "Подхват срывов", price: 500_000, period: "month", hint: "Первыми получать заказы, сорванные другими владельцами" },
  review_gift: { title: "Подарок за отзыв", price: 0, period: "month", hint: "Бесплатно: клиент получает подарок за отзыв" },
} as const satisfies Record<string, { title: string; price: Kopecks; period: "month"; hint: string }>;

export type ServiceCode = keyof typeof SERVICES;

export const BOOST = { title: "Поднять в поиске на 7 дней", price: 150_000 as Kopecks, days: 7 } as const;
