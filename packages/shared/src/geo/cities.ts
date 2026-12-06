/**
 * Справочник населённых пунктов стартовых регионов — временная замена геокодеру,
 * пока не подключены Яндекс Карты. Координаты — центры городов.
 */
export interface City {
  name: string;
  region: string;
  lat: number;
  lng: number;
}

export const CITIES: readonly City[] = [
  { name: "Москва", region: "Москва", lat: 55.7558, lng: 37.6173 },
  { name: "Истра", region: "Московская обл.", lat: 55.9196, lng: 36.8642 },
  { name: "Звенигород", region: "Московская обл.", lat: 55.7299, lng: 36.8553 },
  { name: "Одинцово", region: "Московская обл.", lat: 55.6789, lng: 37.2636 },
  { name: "Красногорск", region: "Московская обл.", lat: 55.8317, lng: 37.3295 },
  { name: "Химки", region: "Московская обл.", lat: 55.8892, lng: 37.4450 },
  { name: "Солнечногорск", region: "Московская обл.", lat: 56.1847, lng: 36.9950 },
  { name: "Дмитров", region: "Московская обл.", lat: 56.3440, lng: 37.5200 },
  { name: "Сергиев Посад", region: "Московская обл.", lat: 56.3153, lng: 38.1358 },
  { name: "Пушкино", region: "Московская обл.", lat: 56.0104, lng: 37.8471 },
  { name: "Мытищи", region: "Московская обл.", lat: 55.9116, lng: 37.7307 },
  { name: "Королёв", region: "Московская обл.", lat: 55.9162, lng: 37.8545 },
  { name: "Ногинск", region: "Московская обл.", lat: 55.8536, lng: 38.4410 },
  { name: "Балашиха", region: "Московская обл.", lat: 55.7963, lng: 37.9382 },
  { name: "Раменское", region: "Московская обл.", lat: 55.5672, lng: 38.2300 },
  { name: "Домодедово", region: "Московская обл.", lat: 55.4363, lng: 37.7660 },
  { name: "Подольск", region: "Московская обл.", lat: 55.4311, lng: 37.5446 },
  { name: "Чехов", region: "Московская обл.", lat: 55.1430, lng: 37.4547 },
  { name: "Серпухов", region: "Московская обл.", lat: 54.9158, lng: 37.4111 },
  { name: "Наро-Фоминск", region: "Московская обл.", lat: 55.3863, lng: 36.7334 },
  { name: "Руза", region: "Московская обл.", lat: 55.7016, lng: 36.1957 },
  { name: "Волоколамск", region: "Московская обл.", lat: 56.0360, lng: 35.9583 },
  { name: "Клин", region: "Московская обл.", lat: 56.3329, lng: 36.7283 },
  { name: "Коломна", region: "Московская обл.", lat: 55.0794, lng: 38.7783 },
  { name: "Санкт-Петербург", region: "Санкт-Петербург", lat: 59.9386, lng: 30.3141 },
  { name: "Краснодар", region: "Краснодарский край", lat: 45.0355, lng: 38.9753 },
  { name: "Сочи", region: "Краснодарский край", lat: 43.5855, lng: 39.7231 },
  { name: "Анапа", region: "Краснодарский край", lat: 44.8946, lng: 37.3165 },
  { name: "Новороссийск", region: "Краснодарский край", lat: 44.7235, lng: 37.7686 },
  { name: "Геленджик", region: "Краснодарский край", lat: 44.5622, lng: 38.0848 },
  { name: "Горячий Ключ", region: "Краснодарский край", lat: 44.6303, lng: 39.1339 },
  { name: "Казань", region: "Татарстан", lat: 55.7887, lng: 49.1221 },
  { name: "Набережные Челны", region: "Татарстан", lat: 55.7436, lng: 52.3958 },
  { name: "Зеленодольск", region: "Татарстан", lat: 55.8466, lng: 48.5010 },
  { name: "Альметьевск", region: "Татарстан", lat: 54.9014, lng: 52.2973 },
  { name: "Елабуга", region: "Татарстан", lat: 55.7600, lng: 52.0544 },
];

const norm = (s: string) => s.toLowerCase().replace(/ё/g, "е").replace(/[^a-zа-я0-9]+/g, " ").trim();

export function suggestCities(query: string, limit = 8): City[] {
  const q = norm(query);
  if (q.length < 2) return [];
  const starts = CITIES.filter((c) => norm(c.name).startsWith(q));
  const contains = CITIES.filter((c) => !starts.includes(c) && (norm(c.name).includes(q) || norm(c.region).includes(q)));
  return [...starts, ...contains].slice(0, limit);
}

export function findCity(name: string): City | null {
  const q = norm(name);
  return CITIES.find((c) => norm(c.name) === q) ?? null;
}

const TRANSLIT: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "e", ж: "zh", з: "z", и: "i", й: "y", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p",
  р: "r", с: "s", т: "t", у: "u", ф: "f", х: "h", ц: "ts", ч: "ch", ш: "sh", щ: "sch", ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya",
};

/** Адрес страницы города: «Сергиев Посад» → «sergiev-posad». */
export function citySlug(name: string): string {
  return [...name.toLowerCase()]
    .map((ch) => TRANSLIT[ch] ?? ch)
    .join("")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function cityBySlug(slug: string): City | null {
  return CITIES.find((c) => citySlug(c.name) === slug) ?? null;
}
