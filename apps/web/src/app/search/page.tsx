/* eslint-disable @next/next/no-img-element -- фото бань отдаёт наш API с ресайзом (?w=) */
import type { Metadata } from "next";
import { Fragment, type ReactNode } from "react";
import { BATH_TYPES } from "@gvidon/shared";
import { AutoSubmitSelect } from "@/components/search/AutoSubmit";
import { SearchMap } from "@/components/search/SearchMap";
import { SearchTopBar } from "@/components/search/SearchTopBar";
import { CorpPickBar, CorpPickBox, CorpPickProvider } from "@/components/search/CorpPick";
import { mskToDate, parseQuery, toParams, type SearchQuery } from "@/lib/search";
import { rub } from "@/lib/format";
import { searchBaths, type SearchResult } from "@/server/catalog";
import { track, trackDemand } from "@/server/metrics";
import { ratingOf } from "@/server/reviews";

// Каждая комбинация адреса и дат — новая страница: в индекс не берём, по ссылкам на бани поисковик ходит
export const metadata: Metadata = { title: "Поиск бани", description: "Свободные мобильные бани и чаны на ваши даты с итоговой ценой и доставкой.", robots: { index: false, follow: true } };
export const dynamic = "force-dynamic";

const ERR = {
  lead_time: "Ближайшая доставка — не раньше чем через 3 часа.",
  invalid_period: "Забор должен быть позже доставки.",
  need_point: "Выберите адрес из подсказок или включите самовывоз.",
} as const;

const EXTRA_WORD: Record<string, string> = { brooms: "веники", herbs_oils: "травы и масла", textile: "текстиль", tub: "чан", firewood_site: "дрова", tea: "чай" };
const TYPE_ORDER = Object.keys(BATH_TYPES) as (keyof typeof BATH_TYPES)[];

function plural(n: number, one: string, few: string, many: string) {
  const m10 = n % 10;
  const m100 = n % 100;
  return m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? few : many;
}

/** Скрытые поля текущего поиска — чтобы каждый фильтр менял только своё. */
function Keep({ q, except }: { q: SearchQuery; except: string[] }) {
  const p = new URLSearchParams(toParams(q));
  for (const k of except) p.delete(k);
  return (
    <>
      {[...p.entries()].map(([k, v], i) => (
        <input key={`${k}${i}`} type="hidden" name={k} value={v} />
      ))}
    </>
  );
}

function Chip({ label, on, children, testId }: { label: string; on: boolean; children: ReactNode; testId?: string }) {
  return (
    <details style={{ position: "relative" }} data-testid={testId}>
      <summary className={on ? "chip on" : "chip"} style={{ listStyle: "none" }}>
        {label} ▾
      </summary>
      <div className="chip-pop" style={{ position: "absolute", top: "44px", left: 0, zIndex: 5, minWidth: "min(220px, calc(100vw - 32px))", maxWidth: "calc(100vw - 32px)", padding: "8px", borderRadius: "10px", background: "#ffffff", border: "1px solid #e2e5ea", boxShadow: "0 8px 24px rgba(21,38,59,.14)" }}>{children}</div>
    </details>
  );
}

const rowLbl = { display: "flex", alignItems: "center", gap: "8px", minHeight: "32px", padding: "0 6px", borderRadius: "6px", fontSize: "13px", fontWeight: 600 } as const;
const box = { width: "15px", height: "15px", margin: 0, accentColor: "#15263b" } as const;
const numInp = { minHeight: "36px", width: "100%", borderRadius: "8px", border: "1.5px solid #e2e5ea", background: "#f4f5f7", font: "600 14px var(--font-manrope)", padding: "0 10px", color: "#15263b" } as const;

function Actions({ resetHref }: { resetHref: string }) {
  return (
    <div style={{ display: "flex", gap: "6px", marginTop: "6px", paddingTop: "6px", borderTop: "1px solid #e2e5ea" }}>
      <a href={resetHref} style={{ flex: 1, minHeight: "32px", display: "inline-flex", alignItems: "center", justifyContent: "center", borderRadius: "6px", font: "700 12px var(--font-manrope)", color: "#5a4a3c", textDecoration: "none" }}>
        Сбросить
      </a>
      <button type="submit" style={{ flex: 1, minHeight: "32px", border: 0, borderRadius: "6px", background: "#15263b", font: "800 12px var(--font-manrope)", color: "#ffffff", cursor: "pointer" }}>
        Показать
      </button>
    </div>
  );
}

/** Выдача по прототипу «2. Поиск: список и карта». */
export default async function SearchPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = parseQuery(await searchParams);
  const deliveryAt = mskToDate(q.from);
  const pickupAt = mskToDate(q.to);
  const point = q.lat !== null && q.lng !== null ? { lat: q.lat, lng: q.lng } : null;
  const ready = deliveryAt && pickupAt && (point || q.self);
  const sortKey = q.sort === "rating" ? "popular" : q.sort;
  const all = ready ? await searchBaths({ point, deliveryAt, pickupAt, selfPickup: q.self, hourlyOnly: q.hourly, sort: sortKey }) : null;
  const ratings = Array.isArray(all) ? await ratingOf(all.map((r) => r.id)) : new Map<string, { avg: number; count: number }>();
  const types = q.types ?? (q.type ? [q.type] : []);

  // Фильтры кроме «Вида бани» — от них считаем количество по видам.
  const base: SearchResult[] = Array.isArray(all)
    ? all.filter(
        (r) =>
          (!q.cap || (r.capacity ?? 0) >= q.cap) &&
          (!q.min || r.quote.orderTotal >= q.min * 100) &&
          (!q.max || r.quote.orderTotal <= q.max * 100) &&
          (!q.rating || (ratings.get(r.id)?.avg ?? 0) >= q.rating) &&
          (!q.tub || r.ownerHasTub || r.type === "hot_tub" || r.type === "plunge_pool"),
      )
    : [];
  const counts = new Map<string, number>();
  for (const r of base) counts.set(r.type, (counts.get(r.type) ?? 0) + 1);
  let results = base.filter((r) => types.length === 0 || types.includes(r.type));
  if (Array.isArray(all)) {
    await track("search");
    if (deliveryAt) await trackDemand(point, deliveryAt, results.length);
  }
  if (q.sort === "rating") results = [...results].sort((a, b) => (ratings.get(b.id)?.avg ?? 0) - (ratings.get(a.id)?.avg ?? 0) || (ratings.get(b.id)?.count ?? 0) - (ratings.get(a.id)?.count ?? 0));

  const href = (patch: Partial<SearchQuery>) => `/search?${toParams({ ...q, ...patch })}`;
  const chosen: { label: string; href: string }[] = [
    ...types.map((t) => ({ label: BATH_TYPES[t as keyof typeof BATH_TYPES] ?? t, href: href({ types: types.filter((x) => x !== t), type: undefined }) })),
    ...(q.tub ? [{ label: "Чан или купель", href: href({ tub: undefined }) }] : []),
    ...(q.cap ? [{ label: `от ${q.cap} человек`, href: href({ cap: undefined }) }] : []),
    ...(q.min || q.max ? [{ label: `${q.min ? `от ${q.min.toLocaleString("ru-RU")}` : ""}${q.max ? ` до ${q.max.toLocaleString("ru-RU")}` : ""} ₽`.trim(), href: href({ min: undefined, max: undefined }) }] : []),
    ...(q.rating ? [{ label: `рейтинг от ${String(q.rating).replace(".", ",")}`, href: href({ rating: undefined }) }] : []),
    ...(q.hourly ? [{ label: "почасовая", href: href({ hourly: undefined }) }] : []),
  ];
  const resetAll = href({ types: undefined, type: undefined, tub: undefined, cap: undefined, min: undefined, max: undefined, rating: undefined, hourly: undefined });

  const Wrap = q.corp ? CorpPickProvider : Fragment;
  return (
    <Wrap>
    <main className="p-Search" style={{ fontFamily: "var(--font-manrope), sans-serif", color: "#15263b", background: "#ffffff", minHeight: "980px", display: "flex", flexDirection: "column" }}>
      <h1 className="sr-only">{q.corp ? "Подбор бань и чанов на мероприятие" : q.addr ? `Свободные бани: ${q.addr}` : "Поиск свободной бани"}</h1>
      <SearchTopBar q={q} />
      {q.corp && (
        <div data-testid="corp-mode" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "12px", padding: "12px 24px", background: "#fbf3e0", borderBottom: "1.5px solid #c9962f", fontSize: "14px" }}>
          <span className="tag">КОРПОРАТИВ</span>
          <span style={{ flex: "1 1 320px" }}>Отметьте галочками несколько бань и чанов — они поедут на ваш адрес в одном заказе. Оплата одна, каждый владелец подтверждает свою баню.</span>
          <a href={`/search?${toParams({ ...q, corp: undefined })}`} style={{ fontWeight: 700 }}>
            Обычный поиск
          </a>
        </div>
      )}

      <div style={{ padding: "14px 24px", display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center", borderBottom: "1px solid #e2e5ea" }} aria-label="Фильтры">
        <Chip label={types.length ? `Вид бани: ${types.map((t) => (BATH_TYPES[t as keyof typeof BATH_TYPES] ?? t).toLowerCase()).join(", ")}` : "Вид бани"} on={types.length > 0} testId="filter-type">
          <form method="get" action="/search" role="group" aria-label="Вид бани" style={{ display: "flex", flexDirection: "column" }}>
            <Keep q={q} except={["type"]} />
            {TYPE_ORDER.map((t) => (
              <label key={t} style={rowLbl}>
                <input type="checkbox" name="type" value={t} defaultChecked={types.includes(t)} style={box} /> {BATH_TYPES[t]}
                <span style={{ marginLeft: "auto", color: "#5a4a3c", fontWeight: 500, fontSize: "12px" }}>{counts.get(t) ?? 0}</span>
              </label>
            ))}
            <Actions resetHref={href({ types: undefined, type: undefined })} />
          </form>
        </Chip>
        <Chip label="Чан и купель" on={Boolean(q.tub)}>
          <form method="get" action="/search" style={{ display: "flex", flexDirection: "column" }}>
            <Keep q={q} except={["tub"]} />
            <label style={rowLbl}>
              <input type="checkbox" name="tub" value="1" defaultChecked={q.tub} style={box} /> Можно добавить чан или купель
            </label>
            <Actions resetHref={href({ tub: undefined })} />
          </form>
        </Chip>
        <Chip label="Вместимость" on={Boolean(q.cap)} testId="filter-cap">
          <form method="get" action="/search" style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <Keep q={q} except={["cap"]} />
            <label style={{ ...rowLbl, flexDirection: "column", alignItems: "stretch" }}>
              Гостей от
              <input name="cap" type="number" min={1} max={100} defaultValue={q.cap ?? ""} style={numInp} aria-label="Гостей от" />
            </label>
            <Actions resetHref={href({ cap: undefined })} />
          </form>
        </Chip>
        <Chip label="Цена от — до" on={Boolean(q.min || q.max)}>
          <form method="get" action="/search" style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <Keep q={q} except={["min", "max"]} />
            <div style={{ display: "flex", gap: "6px" }}>
              <input name="min" type="number" min={1} placeholder="от, ₽" defaultValue={q.min ?? ""} style={numInp} aria-label="Цена от, ₽" />
              <input name="max" type="number" min={1} placeholder="до, ₽" defaultValue={q.max ?? ""} style={numInp} aria-label="Итого до, ₽" />
            </div>
            <span style={{ fontSize: "12px", color: "#5a4a3c" }}>итог за ваши даты с доставкой</span>
            <Actions resetHref={href({ min: undefined, max: undefined })} />
          </form>
        </Chip>
        <Chip label="Рейтинг" on={Boolean(q.rating)}>
          <form method="get" action="/search" style={{ display: "flex", flexDirection: "column" }}>
            <Keep q={q} except={["rating"]} />
            {[4, 4.5, 4.8].map((v) => (
              <label key={v} style={rowLbl}>
                <input type="radio" name="rating" value={v} defaultChecked={q.rating === v} style={box} /> ★ от {String(v).replace(".", ",")}
              </label>
            ))}
            <Actions resetHref={href({ rating: undefined })} />
          </form>
        </Chip>
        <Chip label="Все фильтры" on={Boolean(q.hourly)}>
          <form method="get" action="/search" style={{ display: "flex", flexDirection: "column" }}>
            <Keep q={q} except={["hourly", "self"]} />
            <label style={rowLbl}>
              <input type="checkbox" name="hourly" value="1" defaultChecked={q.hourly} style={box} /> Почасовая аренда
            </label>
            <label style={rowLbl}>
              <input type="checkbox" name="self" value="1" defaultChecked={q.self} style={box} /> Заберу сам (самовывоз)
            </label>
            <Actions resetHref={resetAll} />
          </form>
        </Chip>
        <span style={{ flex: "1 1 auto" }} />
        <form method="get" action="/search">
          <Keep q={q} except={["sort"]} />
          <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "14px", fontWeight: 600 }}>
            Сортировка
            <AutoSubmitSelect name="sort" defaultValue={q.sort === "popular" ? "popular" : q.sort} style={{ minHeight: "40px", borderRadius: "10px", border: "1.5px solid #e2e5ea", background: "#f4f5f7", font: "600 14px var(--font-manrope)", padding: "0 10px", color: "#15263b" }}>
              <option value="popular">Рекомендуем</option>
              <option value="price">Дешевле</option>
              <option value="rating">Рейтинг</option>
              <option value="distance">Ближе</option>
            </AutoSubmitSelect>
          </label>
        </form>
      </div>

      {!ready && <p style={{ padding: "24px", color: "#5a4a3c" }}>Укажите адрес и время, чтобы увидеть свободные бани с итоговой ценой.</p>}
      {typeof all === "string" && (
        <p role="alert" style={{ margin: "16px 24px", padding: "10px 14px", borderRadius: "10px", background: "#fbe9e4", color: "#b5462b", fontWeight: 600 }}>
          {ERR[all]}
        </p>
      )}

      {Array.isArray(all) && (
        <>
          <div style={{ padding: "10px 24px", display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center", fontSize: "14px" }}>
            <strong data-testid="results-count">
              {results.length} {plural(results.length, "баня свободна", "бани свободны", "бань свободны")} на ваши даты
            </strong>
            {chosen.length > 0 && <span style={{ color: "#5a4a3c" }}>· выбрано:</span>}
            {chosen.map((c) => (
              <a key={c.label} href={c.href} style={{ display: "inline-flex", alignItems: "center", gap: "6px", minHeight: "32px", padding: "0 10px", borderRadius: "8px", background: "#efdcae", font: "700 13px var(--font-manrope)", color: "#15263b", textDecoration: "none" }}>
                {c.label} <span aria-hidden="true">✕</span>
              </a>
            ))}
            {chosen.length > 0 && (
              <a href={resetAll} style={{ font: "700 13px var(--font-manrope)", color: "#7b3f22" }}>
                Сбросить
              </a>
            )}
          </div>
          <div style={{ flex: 1, display: "flex", flexWrap: "wrap", gap: 0, minHeight: 0 }}>
            {results.length === 0 ? (
              <div style={{ flex: "1 1 620px", padding: "8px 24px 24px" }}>
                <div style={{ padding: "24px", borderRadius: "14px", background: "#f4f5f7" }}>
                  <p style={{ margin: 0, fontWeight: 800 }}>На эти даты по этому адресу свободных бань нет.</p>
                  <p style={{ margin: "6px 0 0", color: "#5a4a3c" }}>Попробуйте другие даты, уберите фильтры или включите самовывоз.</p>
                </div>
              </div>
            ) : (
              <ul data-testid="results" style={{ listStyle: "none", margin: 0, flex: "1 1 620px", minWidth: 0, padding: "8px 24px 24px", display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: "20px", alignContent: "start" }}>
                {results.map((r, i) => {
                  const rt = ratings.get(r.id);
                  const badge = r.tariff === "brand" ? { t: "ЦАРЬ ГВИДОН", bg: "#c9962f" } : r.tariff === "priority" ? { t: "ПРИОРИТЕТ", bg: "#efdcae" } : r.isNew ? { t: "НОВАЯ", bg: "#f4f5f7" } : null;
                  const extras = [r.baseCity, !q.self && r.distanceKm !== null ? `${Math.round(r.distanceKm)} км до вас` : null, r.extraCats.map((c) => EXTRA_WORD[c] ?? c).slice(0, 2).join(", ") || null].filter(Boolean).join(" · ");
                  const link = `/baths/${r.id}?${toParams(q)}`;
                  return (
                    <li key={r.id} style={{ position: "relative" }}>
                      {q.corp && <CorpPickBox id={r.id} title={r.title} />}
                      <a href={link} aria-label={`${r.title}: подробнее`} style={{ display: "flex", flexDirection: "column", borderRadius: "14px", overflow: "hidden", background: "#f4f5f7", textDecoration: "none", color: "#15263b", boxShadow: "0 1px 2px rgba(21,38,59,.08), 0 6px 20px rgba(21,38,59,.08)", outline: i === 0 ? "2px solid #c9962f" : "0", height: "100%" }}>
                        <div className={r.photoId ? undefined : "ph"} style={{ height: "150px", position: "relative", background: "#ebdfca" }}>
                          {r.photoId ? <img src={`/api/media/${r.photoId}?w=640`} alt={r.title} loading="lazy" decoding="async" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} /> : "Фото"}
                          {r.photoCount > 1 && <span style={{ position: "absolute", right: "10px", bottom: "10px", padding: "2px 8px", borderRadius: "6px", background: "rgba(12,22,36,.6)", color: "#f3e9d8", font: "700 11px var(--font-manrope)" }}>1 / {r.photoCount}</span>}
                          {badge && <span style={{ position: "absolute", top: "10px", left: "10px", padding: "3px 8px", borderRadius: "6px", background: badge.bg, color: "#15263b", font: "800 11px var(--font-manrope)", letterSpacing: ".1em" }}>{badge.t}</span>}
                        </div>
                        <div style={{ padding: "12px 16px 16px", display: "flex", flexDirection: "column", gap: "6px", flex: 1 }}>
                          <div style={{ display: "flex", justifyContent: "space-between", fontSize: "12px", fontWeight: 600, color: "#5a4a3c" }}>
                            <span>
                              {BATH_TYPES[r.type as keyof typeof BATH_TYPES]}
                              {r.capacity ? ` · до ${r.capacity}` : ""}
                            </span>
                            <span>{rt ? `★ ${rt.avg.toFixed(1).replace(".", ",")} (${rt.count})` : "новая"}</span>
                          </div>
                          <strong style={{ fontSize: "17px", lineHeight: "22px" }}>{r.title}</strong>
                          <span style={{ fontSize: "13px", color: "#5a4a3c" }}>{extras}</span>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginTop: "auto", paddingTop: "4px" }}>
                            <div style={{ display: "flex", flexDirection: "column" }}>
                              <span style={{ fontSize: "21px", fontWeight: 800, fontVariantNumeric: "tabular-nums" }} data-testid="result-total">
                                {rub(r.quote.orderTotal)}
                              </span>
                              <span style={{ fontSize: "12px", color: "#5a4a3c" }} data-testid="result-breakdown">
                                {r.quote.rental.mode === "hourly" ? `${r.quote.rental.units} ч` : `${r.quote.rental.units} сут.`} — {rub(r.quote.rental.total)}
                                {q.self ? " · самовывоз" : ` + доставка ${rub(r.quote.deliveryTotal)}`}
                              </span>
                            </div>
                            <span style={{ fontSize: "12px", color: "#5a4a3c", textAlign: "right" }}>
                              залог
                              <br />
                              {rub(r.quote.deposit)}
                            </span>
                          </div>
                        </div>
                      </a>
                    </li>
                  );
                })}
              </ul>
            )}
            <SearchMap center={q.self ? null : point} label={q.addr || "Ваш адрес"} baths={results.slice(0, 12).map((r) => ({ id: r.id, title: r.title, base: r.base, baseCity: r.baseCity, distanceKm: r.distanceKm, total: r.quote.orderTotal, href: `/baths/${r.id}?${toParams(q)}` }))} />
          </div>
        </>
      )}
      {q.corp && Array.isArray(all) && <CorpPickBar items={results.map((r) => ({ id: r.id, title: r.title, total: r.quote.orderTotal }))} qs={toParams({ ...q, corp: undefined })} />}
    </main>
    </Wrap>
  );
}
