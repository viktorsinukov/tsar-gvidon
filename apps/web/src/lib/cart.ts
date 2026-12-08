/** Корзина в адресной строке: допы «id:кол-во», ещё бани владельца, заявка на банщика «часы-взрослые-дети». */
export interface CartParams {
  bathId: string;
  extras: { id: string; qty: number }[];
  also: string[];
  /** Фирменные допы «★»: код позиции и количество. */
  brand: { code: string; qty: number }[];
  bather: { hours: number; adults: number; kids: number } | null;
  comment: string;
  /** Корпоративный заказ: несколько бань и чанов разных владельцев (до 10) одним оформлением. */
  corp?: boolean;
}

type Raw = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const UUID = /^[0-9a-f-]{36}$/i;

export function parseCart(raw: Raw): CartParams {
  const extras = one(raw.ex)
    .split(",")
    .map((p) => p.split(":"))
    .filter(([id, n]) => UUID.test(id ?? "") && /^\d{1,2}$/.test(n ?? ""))
    .map(([id, n]) => ({ id: id as string, qty: Math.min(20, Math.max(1, Number(n))) }))
    .slice(0, 30);
  const brand = one(raw.br)
    .split(",")
    .map((p) => p.split(":"))
    .filter(([code, n]) => /^[a-z]{2,12}$/.test(code ?? "") && /^\d{1,2}$/.test(n ?? ""))
    .map(([code, n]) => ({ code: code as string, qty: Math.min(10, Math.max(1, Number(n))) }))
    .slice(0, 20);
  const corp = one(raw.corp) === "1";
  const also = [...new Set(one(raw.also).split(",").filter((x) => UUID.test(x)))].slice(0, corp ? 9 : 5);
  const b = /^(\d{1,2})-(\d{1,2})-(\d{1,2})$/.exec(one(raw.bather));
  const bather = b ? { hours: Math.min(12, Math.max(1, Number(b[1]))), adults: Math.min(12, Math.max(1, Number(b[2]))), kids: Math.min(10, Number(b[3])) } : null;
  return { bathId: UUID.test(one(raw.bath)) ? one(raw.bath) : "", extras, also, brand, bather, comment: one(raw.c).slice(0, 1000), corp };
}

export function cartParams(c: Partial<CartParams>): string {
  const p = new URLSearchParams();
  if (c.bathId) p.set("bath", c.bathId);
  if (c.extras && c.extras.length) p.set("ex", c.extras.map((e) => `${e.id}:${e.qty}`).join(","));
  if (c.also && c.also.length) p.set("also", c.also.join(","));
  if (c.brand && c.brand.length) p.set("br", c.brand.map((b) => `${b.code}:${b.qty}`).join(","));
  if (c.bather) p.set("bather", `${c.bather.hours}-${c.bather.adults}-${c.bather.kids}`);
  if (c.comment) p.set("c", c.comment);
  if (c.corp) p.set("corp", "1");
  return p.toString();
}
