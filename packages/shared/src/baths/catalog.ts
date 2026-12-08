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

/**
 * «Что внутри» по прототипу «6.2 Новая баня: что внутри»: пункты по группам, у части — уточнение
 * (размер площадки, объём бака…). На карточке бани: есть — ✓ с уточнением, нет — «—».
 */
export const CHECKLIST = {
  main: {
    title: "Основное",
    items: { steam_dressing: "Парная + предбанник", washing_room: "Отдельная моечная", site_size: "Размер площадки", access: "Подъезд" },
  },
  stove: {
    title: "Печь и пар",
    items: { stove: "Печь", hot_tank: "Бак горячей воды", stones: "Камни", warmup: "Прогрев", thermometer: "Термометр и гигрометр", sand_timer: "Песочные часы" },
  },
  power: {
    title: "Свет и электричество",
    items: { led: "LED-освещение", battery_light: "Автономный свет", socket_only: "Работает только от розетки", needs_220: "Розетка 220 В", extension: "Удлинитель в комплекте" },
  },
  water: {
    title: "Вода",
    items: { bucket: "Обливное ведро", shower: "Душ", drain: "Слив и трап", water_connection: "Подключение к воде", plunge_near: "Купель рядом" },
  },
  comfort: {
    title: "Комфорт",
    items: { benches: "Лавки в парной", bench_outside: "Скамейка снаружи", table_hangers: "Столик и вешалки", music: "Колонка и музыка", panoramic_window: "Панорамное окно", porch: "Крыльцо с навесом" },
  },
  safety: {
    title: "Безопасность",
    items: { extinguisher: "Огнетушитель", stove_guard: "Ограждение печи", first_aid: "Аптечка", kids_ok: "Подходит для детей до 7 лет" },
  },
} as const;
export type ChecklistGroup = keyof typeof CHECKLIST;
/** Отмеченные пункты группы: ключ → уточнение (пустая строка, если без уточнения). */
export type Checklist = Partial<Record<ChecklistGroup, Record<string, string>>>;

/** Пункты старого формата (список ключей) → новые пункты с уточнением. */
const LEGACY_CHECKLIST: Record<string, [ChecklistGroup, string, string]> = {
  dressing_room: ["main", "steam_dressing", ""],
  steam_room: ["main", "steam_dressing", ""],
  washing_room: ["main", "washing_room", ""],
  terrace: ["comfort", "porch", ""],
  panoramic_window: ["comfort", "panoramic_window", ""],
  wood_stove: ["stove", "stove", "дровяная"],
  electric_stove: ["stove", "stove", "электрическая"],
  stones: ["stove", "stones", ""],
  lighting: ["power", "led", ""],
  led: ["power", "led", ""],
  sockets: ["power", "needs_220", ""],
  cable_220: ["power", "extension", ""],
  water_tank: ["stove", "hot_tank", ""],
  boiler: ["stove", "hot_tank", ""],
  shower: ["water", "shower", ""],
  drain: ["water", "drain", ""],
  table: ["comfort", "table_hangers", ""],
  hangers: ["comfort", "table_hangers", ""],
  music: ["comfort", "music", ""],
  extinguisher: ["safety", "extinguisher", ""],
  first_aid: ["safety", "first_aid", ""],
  fire_sheet: ["safety", "stove_guard", ""],
  thermometer: ["stove", "thermometer", ""],
};

/** Позиции «Входит в комплект» из прототипа «6.3»; можно добавить свою. */
export const KIT_ITEMS = {
  brooms: "Веник",
  firewood: "Дрова",
  kindling: "Розжиг и спички",
  hats: "Банные шапки",
  mats: "Подстилки",
  oils: "Эфирные масла",
  ladles: "Ковш и шайка",
  towels: "Полотенца",
  slippers: "Тапочки",
} as const;
export type KitItemCode = keyof typeof KIT_ITEMS;
/** Позиция комплекта: код (стандартный или «custom-N»), название, сколько (текстом) и уточнение. */
export interface KitEntry {
  item: string;
  label: string;
  qty: string;
  note: string;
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

/** Оставляет только известные пункты чек-листа (защита от мусора в JSON). Понимает и старый формат — список ключей. */
export function sanitizeChecklist(input: unknown): Checklist {
  const out: Checklist = {};
  if (!input || typeof input !== "object") return out;
  const put = (g: ChecklistGroup, key: string, val: string) => {
    const allowed = CHECKLIST[g].items as Record<string, string>;
    if (!(key in allowed)) return;
    (out[g] ??= {})[key] = val.trim().slice(0, 60);
  };
  for (const [group, raw] of Object.entries(input as Record<string, unknown>)) {
    if (!(group in CHECKLIST)) continue;
    const g = group as ChecklistGroup;
    if (Array.isArray(raw)) {
      for (const k of raw) {
        if (typeof k !== "string") continue;
        const legacy = LEGACY_CHECKLIST[k];
        if (legacy) put(legacy[0], legacy[1], legacy[2]);
        else put(g, k, "");
      }
    } else if (raw && typeof raw === "object") {
      for (const [k, v] of Object.entries(raw as Record<string, unknown>)) if (typeof v === "string" || v === true) put(g, k, typeof v === "string" ? v : "");
    }
  }
  return out;
}

/** Комплект: новый формат {item,label,qty,note}; старый {item,qty:число} переводится в «N шт». */
export function sanitizeKit(input: unknown): KitEntry[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const out: KitEntry[] = [];
  for (const e of input) {
    if (!e || typeof e !== "object" || out.length >= 30) continue;
    const r = e as { item?: unknown; label?: unknown; qty?: unknown; note?: unknown };
    const item = typeof r.item === "string" ? r.item.slice(0, 40) : "";
    if (!item || seen.has(item)) continue;
    const std = (KIT_ITEMS as Record<string, string>)[item];
    if (!std && !/^custom-\d{1,3}$/.test(item)) continue;
    const label = (typeof r.label === "string" && r.label.trim() ? r.label.trim() : std ?? "").slice(0, 60);
    if (!label) continue;
    let qty = "";
    if (typeof r.qty === "number" && Number.isInteger(r.qty) && r.qty >= 1 && r.qty <= 100) qty = `${r.qty} шт`;
    else if (typeof r.qty === "string") qty = r.qty.trim().slice(0, 20);
    if (!qty) continue;
    const note = typeof r.note === "string" ? r.note.trim().slice(0, 80) : "";
    seen.add(item);
    out.push({ item, label, qty, note });
  }
  return out;
}
