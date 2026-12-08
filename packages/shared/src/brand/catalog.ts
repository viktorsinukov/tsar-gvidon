/**
 * Фирменные допы «Царь Гвидон» (прототип «5.8 ★ Фирменные допы»): каталог инвентаря с брендированием.
 * Владелец на тарифе «Бренд» покупает вещь у нас, она общая для всех его бань; клиент заказывает её вместе с баней.
 * Цены — копейки, ориентировочные; аренду для клиента владелец меняет сам.
 */
import type { Kopecks } from "../money/money";

export const BRAND_CATEGORIES = [
  { id: "water", label: "Вода и охлаждение" },
  { id: "rest", label: "Отдых на площадке" },
  { id: "fire", label: "Огонь и еда" },
  { id: "light", label: "Укрытие и свет" },
  { id: "textile", label: "Текстиль и аксессуары" },
  { id: "act", label: "Активности" },
] as const;

export type BrandCategory = (typeof BRAND_CATEGORIES)[number]["id"];

export interface BrandItem {
  code: string;
  category: BrandCategory;
  /** Подпись на заглушке фото: «БАССЕЙН». */
  tag: string;
  title: string;
  /** Как нанесён бренд. */
  branding: string;
  price: Kopecks;
  /** Аренда для клиента по умолчанию; 0 — «в комплекте». */
  rent: Kopecks;
}

const row = (category: BrandCategory, code: string, tag: string, title: string, branding: string, price: number, rent: number): BrandItem => ({ code, category, tag, title, branding, price: price * 100, rent: rent * 100 });

export const BRAND_ITEMS: readonly BrandItem[] = [
  row("water", "pool", "БАССЕЙН", "Надувной бассейн 3 × 2 м", "печать на ПВХ на заводе", 14900, 1500),
  row("water", "kupel", "КУПЕЛЬ", "Надувная купель Ø 1,5 м", "печать на борту, чехол с логотипом", 9900, 1000),
  row("water", "frame", "КАРКАС", "Каркасная купель", "печать на тенте", 19900, 1500),
  row("water", "barrel", "БОЧКА", "Купель-бочка деревянная", "выжигание, обручи с вензелем", 45000, 1500),
  row("water", "chan", "ЧАН", "Банный чан на прицепе", "гравировка на обшивке, табличка", 220000, 4000),
  row("water", "water", "ВЕДРО", "Обливное ведро-водопад", "гравировка на дереве", 9900, 0),
  row("water", "ice", "ЛЁД", "Брендированные мешки для льда", "печать на мешке", 30, 400),
  row("rest", "lamzak", "ЛАМЗАК", "Надувной шезлонг-ламзак", "печать на ткани и сумке", 2900, 300),
  row("rest", "sofa", "ДИВАН", "Надувной диван", "печать на ПВХ", 5900, 600),
  row("rest", "bag", "МЕШОК", "Кресло-мешок", "вышивка или печать на чехле", 4900, 400),
  row("rest", "lounger", "ШЕЗЛОНГ", "Деревянный шезлонг", "выжигание, ткань с печатью", 7900, 500),
  row("rest", "hammock", "ГАМАК", "Гамак с каркасом", "вышивка, печать на мешке", 8900, 400),
  row("rest", "plaid", "ПЛЕД", "Плед", "жаккард с логотипом", 1900, 250),
  row("rest", "table", "СТОЛ", "Складной стол и лавки", "выжигание на столешнице", 12900, 800),
  row("fire", "grill", "МАНГАЛ", "Мангал с решёткой и шампурами", "лазерная вырезка, гравировка шампуров", 9900, 1000),
  row("fire", "kazan", "КАЗАН", "Казан на треноге", "гравировка, кованый вензель", 11900, 1200),
  row("fire", "bowl", "ЧАША", "Костровая чаша", "вырезка орнамента в металле", 14900, 1200),
  row("fire", "samovar", "САМОВАР", "Самовар дровяной", "гравировка, медальон", 15900, 1000),
  row("fire", "tea", "ЧАЙ", "Набор посуды для чая", "деколь на керамике", 3900, 400),
  row("fire", "picnic", "ПИКНИК", "Набор для пикника", "вышивка на сумке, гравировка доски", 4900, 500),
  row("light", "tent", "ШАТЁР", "Шатёр-навес 3 × 3 м", "печать на тенте и флагах", 24900, 2500),
  row("light", "garland", "ГИРЛЯНДА", "Гирлянда и фонари", "гравировка на фонарях", 3900, 500),
  row("light", "neon", "ВЫВЕСКА", "Неоновая вывеска «Царь Гвидон»", "вывеска — сама бренд", 12900, 800),
  row("light", "power", "СТАНЦИЯ", "Зарядная станция", "брендированный кейс", 34900, 2000),
  row("light", "heater", "ОБОГРЕВ", "Уличный газовый обогреватель", "кожух с логотипом", 19900, 1200),
  row("textile", "hats", "ШАПКИ", "Банные шапки, 4 шт", "тиснение на войлоке", 1600, 250),
  row("textile", "towels", "ТЕКСТИЛЬ", "Набор: простыни, полотенца, халаты", "вышивка, жаккард", 9900, 600),
  row("textile", "kit", "НАБОР", "Банный набор в сумке", "печать на сумке", 2900, 600),
  row("textile", "wood", "УТВАРЬ", "Ковш, шайка, запарник", "выжигание", 3900, 0),
  row("textile", "thermo", "ТЕРМОМЕТР", "Термометр и песочные часы", "гравировка", 1900, 0),
  row("textile", "oils", "МАСЛА", "Масла и травы в этикетке бренда", "этикетка", 150, 300),
  row("act", "sup", "САП", "САП-борд с веслом", "печать на доске и весле", 29900, 1500),
  row("act", "bike", "ВЕЛО", "Велосипед", "наклейки на раму", 24900, 800),
  row("act", "tube", "ТЮБИНГ", "Тюбинг (зима)", "печать на чехле", 4900, 300),
  row("act", "games", "ИГРЫ", "Городки, кубб, нарды", "выжигание", 3900, 300),
  row("act", "speaker", "КОЛОНКА", "Колонка Bluetooth", "наклейка, чехол", 5900, 400),
];

export function brandItem(code: string): BrandItem | null {
  return BRAND_ITEMS.find((i) => i.code === code) ?? null;
}

/** Состояния позиции у владельца: заказ в обработке → ждём поставку → на стоянке → размещено / скрыто. */
export const BRAND_STATUSES = ["processing", "awaiting", "arrived", "placed", "hidden"] as const;
export type BrandStatus = (typeof BRAND_STATUSES)[number];

/** Можно ли нажать «Разместить для клиента» / «Скрыть» / «Купить». Без тарифа «Бренд» — ничего. */
export function brandActions(brandTariff: boolean, status: BrandStatus | null) {
  return {
    place: brandTariff && (status === "arrived" || status === "hidden"),
    hide: brandTariff && status === "placed",
    buy: brandTariff && status === null,
    more: brandTariff && status !== null,
  };
}

/** Сколько штук свободно на даты: всего минус занятые пересекающимися заказами. */
export function brandFree(qty: number, busy: readonly { from: Date; to: Date; qty: number }[], from: Date, to: Date): number {
  const taken = busy.filter((b) => b.from < to && b.to > from).reduce((a, b) => a + b.qty, 0);
  return Math.max(0, qty - taken);
}
