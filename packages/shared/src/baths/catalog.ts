/**
 * Справочники карточки бани (ТЗ 6.2): типы, чек-лист «что внутри» по группам,
 * бесплатный комплект, категории платных допов.
 * Ключи хранятся в базе, подписи — только здесь: переименование не ломает данные.
 */

export const BATH_TYPES = {
  barrel: "Баня-бочка",
  quadro: "Квадро",
  on_wheels: "Баня на колёсах",
  hot_tub: "Чан",
  plunge_pool: "Купель",
} as const;
export type BathTypeCode = keyof typeof BATH_TYPES;

export const CHECKLIST = {
  main: {
    title: "Основное",
    items: { dressing_room: "Предбанник", steam_room: "Парилка", washing_room: "Помывочная", terrace: "Терраса", panoramic_window: "Панорамное окно" },
  },
  stove: {
    title: "Печь и пар",
    items: { wood_stove: "Дровяная печь", electric_stove: "Электропечь", stones: "Камни", steam_generator: "Парогенератор", chimney: "Дымоход с искрогасителем" },
  },
  power: {
    title: "Свет и электричество",
    items: { lighting: "Освещение", sockets: "Розетки", cable_220: "Кабель 220 В в комплекте", led: "Подсветка" },
  },
  water: {
    title: "Вода",
    items: { water_tank: "Бак для воды", shower: "Душ", drain: "Слив", boiler: "Нагрев воды" },
  },
  comfort: {
    title: "Комфорт",
    items: { table: "Стол и лавки", hangers: "Вешалки", mirror: "Зеркало", music: "Музыка", heater: "Обогрев предбанника" },
  },
  safety: {
    title: "Безопасность",
    items: { extinguisher: "Огнетушитель", first_aid: "Аптечка", fire_sheet: "Противопожарный лист", thermometer: "Термометр и гигрометр" },
  },
} as const;
export type ChecklistGroup = keyof typeof CHECKLIST;
export type Checklist = Partial<Record<ChecklistGroup, string[]>>;

export const KIT_ITEMS = {
  brooms: "Веники",
  firewood: "Дрова",
  hats: "Шапки",
  oils: "Масла",
  ladles: "Ковш и запарник",
  towels: "Полотенца",
  slippers: "Тапочки",
} as const;
export type KitItemCode = keyof typeof KIT_ITEMS;
export interface KitEntry {
  item: KitItemCode;
  qty: number;
}

export const EXTRA_CATEGORIES = {
  brooms: "Веники",
  herbs_oils: "Травы и масла",
  textile: "Текстиль",
  tub: "Чан и купель",
  firewood_site: "Дрова и площадка",
  tea: "Чай",
} as const;
export type ExtraCategory = keyof typeof EXTRA_CATEGORIES;

/** Оставляет только известные пункты чек-листа (защита от мусора в JSON). */
export function sanitizeChecklist(input: unknown): Checklist {
  const out: Checklist = {};
  if (!input || typeof input !== "object") return out;
  for (const [group, def] of Object.entries(CHECKLIST) as [ChecklistGroup, (typeof CHECKLIST)[ChecklistGroup]][]) {
    const raw = (input as Record<string, unknown>)[group];
    if (!Array.isArray(raw)) continue;
    const allowed = new Set(Object.keys(def.items));
    const items = [...new Set(raw.filter((x): x is string => typeof x === "string" && allowed.has(x)))];
    if (items.length) out[group] = items;
  }
  return out;
}

export function sanitizeKit(input: unknown): KitEntry[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const out: KitEntry[] = [];
  for (const e of input) {
    if (!e || typeof e !== "object") continue;
    const item = (e as { item?: unknown }).item;
    const qty = (e as { qty?: unknown }).qty;
    if (typeof item !== "string" || !(item in KIT_ITEMS) || seen.has(item)) continue;
    if (typeof qty !== "number" || !Number.isInteger(qty) || qty < 1 || qty > 100) continue;
    seen.add(item);
    out.push({ item: item as KitItemCode, qty });
  }
  return out;
}
