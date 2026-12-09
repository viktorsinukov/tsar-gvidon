/* eslint-disable @next/next/no-img-element -- фото бань отдаёт наш API с ресайзом (?w=) */
import type { Metadata } from "next";
import { cache } from "react";
import { notFound } from "next/navigation";
import { BATH_TYPES, CHECKLIST, DEFAULT_SETTINGS, QUOTE_FAILURE_TEXT, formatHHMM, discountDelivery, quoteBath, type ChecklistGroup } from "@gvidon/shared";
import { prisma } from "@gvidon/db";
import { rub } from "@/lib/format";
import { mskToDate, parseQuery, toParams } from "@/lib/search";
import { inDeliveryZone, publicBath, straightKmFor } from "@/server/catalog";
import { track } from "@/server/metrics";
import { publicReviews, ratingOf } from "@/server/reviews";
import { AlsoCards, BathCart, CartProvider, type AlsoOption, type BrandOffer, type Offer } from "./cart";
import { publicBrand } from "@/server/brand";
import { dayMon } from "@/lib/format";
import { DatesForm } from "./DatesForm";
import { OsmMap } from "@/components/map/OsmMap";
import { JsonLd } from "@/components/JsonLd";

/** Заголовок страницы и сама страница берут баню одним запросом к базе на заход */
const bathOnce = cache(publicBath);

export const dynamic = "force-dynamic";

const MONTHS = ["январе", "феврале", "марте", "апреле", "мае", "июне", "июле", "августе", "сентябре", "октябре", "ноябре", "декабре"];
const MONTHS_GEN = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
const MONTHS_NOM = ["январь", "февраль", "март", "апрель", "май", "июнь", "июль", "август", "сентябрь", "октябрь", "ноябрь", "декабрь"];
const GIFT: Record<string, string> = { discount10: "скидка 10 % на следующий заказ", brooms: "веники в подарок" };

function plural(n: number, one: string, few: string, many: string) {
  const m10 = n % 10;
  const m100 = n % 100;
  return m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? few : many;
}

/** «20 дек, 12:00» по Москве. */
function shortDt(d: Date): string {
  const m = new Date(d.getTime() + 3 * 3_600_000);
  return `${m.getUTCDate()} ${MONTHS_GEN[m.getUTCMonth()]!.slice(0, 3)}, ${String(m.getUTCHours()).padStart(2, "0")}:${String(m.getUTCMinutes()).padStart(2, "0")}`;
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const b = await bathOnce((await params).id);
  if (!b) return { title: "Баня не найдена", robots: { index: false } };
  const kind = BATH_TYPES[b.type as keyof typeof BATH_TYPES] ?? "Мобильная баня";
  const city = b.baseAddress ? (b.baseAddress.split(",")[0] ?? "").trim() : "";
  const from = Math.min(b.pricing.prices.day1, b.pricing.prices.day3plus);
  const description = [`${kind} «${b.title}» в аренду с доставкой${city ? ` — ${city} и окрестности` : ""}.`, b.capacity ? `До ${b.capacity} человек.` : "", from ? `От ${rub(from)} в сутки, итоговая цена с доставкой сразу.` : "", b.radiusKm ? `Привезём до ${b.radiusKm} км.` : "Самовывоз."].filter(Boolean).join(" ").slice(0, 300);
  const image = b.photos[0] ? `/api/media/${b.photos[0]}?w=1280` : "/img/og.jpg";
  return {
    title: `${b.title} — ${kind.toLowerCase()} в аренду${city ? `, ${city}` : ""}`,
    description,
    // Адрес и даты в ссылке не меняют страницу для поисковика: одна каноническая карточка на баню
    alternates: { canonical: `/baths/${b.id}` },
    openGraph: { type: "website", title: b.title, description, images: [{ url: image, alt: b.title }] },
    twitter: { card: "summary_large_image", images: [image] },
  };
}

/** Карточка бани по прототипу «3. Карточка бани». */
export default async function BathPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const bath = await bathOnce((await params).id);
  if (!bath) notFound();
  await track("bath_view");
  const q = parseQuery(await searchParams);
  const deliveryAt = mskToDate(q.from);
  const pickupAt = mskToDate(q.to);
  const point = q.lat !== null && q.lng !== null ? { lat: q.lat, lng: q.lng } : null;
  const km = q.self ? null : straightKmFor(bath, point);

  let offer: Offer | null = null;
  let offerError: string | null = null;
  if (deliveryAt && pickupAt && (point || q.self)) {
    const busy = bath.busy.some((b) => new Date(b.from) < pickupAt && new Date(b.to) > deliveryAt);
    const zoneOk = q.self || (point ? await inDeliveryZone(bath.id, point) : false);
    const quote = quoteBath(bath.pricing, { deliveryAt, pickupAt, selfPickup: q.self, straightKm: km });
    if (busy) offerError = "Баня занята на эти даты";
    else if (!zoneOk) offerError = "Адрес вне зоны доставки этой бани";
    else if (!quote.ok) offerError = QUOTE_FAILURE_TEXT[quote.reason];
    else {
      const daily = quote.rental.mode === "daily";
      const u = quote.rental.units;
      offer = {
        total: quote.orderTotal,
        rental: quote.rental.total,
        rentLabel: daily ? `${u} ${plural(u, "день", "дня", "дней")}${quote.rental.unitPrice ? ` × ${rub(quote.rental.unitPrice)}` : ""}` : `${u} ч`,
        delivery: quote.deliveryTotal,
        deliveryLabel: q.self ? "Самовывоз" : `Доставка и забор${quote.delivery ? `, ${quote.delivery.km} км` : ""}`,
        deposit: quote.deposit,
        periodLabel: daily ? `${u} ${plural(u, "день", "дня", "дней")}` : `${u} ч`,
      };
    }
  }

  // «Ещё у этого владельца» — если у владельца подключена услуга «Показ допов» и есть даты.
  const others = bath.owner.showExtras
    ? await prisma.bath.findMany({ where: { ownerId: bath.ownerId, status: "published", id: { not: bath.id } }, select: { id: true }, orderBy: [{ type: "asc" }, { createdAt: "asc" }], take: 4 })
    : [];
  const alsoOptions: AlsoOption[] = [];
  const tubPct = others.length ? ((await prisma.partnerProfile.findUnique({ where: { userId: bath.ownerId }, select: { tubDiscountPct: true } }))?.tubDiscountPct ?? 0) : 0;
  if (offer && deliveryAt && pickupAt) {
    for (const o of others) {
      const b = await publicBath(o.id);
      if (!b) continue;
      if (b.busy.some((x) => new Date(x.from) < pickupAt && new Date(x.to) > deliveryAt)) continue;
      if (!q.self && point && !(await inDeliveryZone(b.id, point))) continue;
      const raw = quoteBath(b.pricing, { deliveryAt, pickupAt, selfPickup: q.self, straightKm: q.self ? null : straightKmFor(b, point) });
      if (!raw.ok) continue;
      // Чан или купель тем же рейсом — скидка владельца на доставку (как в корзине на сервере)
      const qt = (b.type === "hot_tub" || b.type === "plunge_pool") && !q.self ? discountDelivery(raw, tubPct) : raw;
      const u = qt.rental.units;
      alsoOptions.push({
        id: b.id,
        title: b.title,
        type: BATH_TYPES[b.type as keyof typeof BATH_TYPES] ?? b.type,
        sub: [b.capacity ? `до ${b.capacity} человек` : null, b.year ? `${b.year} г.` : null].filter(Boolean).join(" · "),
        photo: b.photos[0] ? `/api/media/${b.photos[0]}?w=320` : null,
        rentLabel: qt.rental.mode === "daily" ? `${u} ${plural(u, "день", "дня", "дней")}${qt.rental.unitPrice ? ` × ${rub(qt.rental.unitPrice)}` : ""}` : `${u} ч`,
        rent: qt.rental.total,
        delivery: qt.deliveryTotal,
        deposit: qt.deposit,
        total: qt.orderTotal,
      });
    }
  }

  const [reviews, ratings] = await Promise.all([publicReviews(bath.id), ratingOf([bath.id])]);
  const rating = ratings.get(bath.id);
  const city = bath.baseAddress ? (bath.baseAddress.split(",")[0] ?? "").trim() : null;
  // Разметка «товар · цена · рейтинг»: звёзды и цена в выдаче Яндекса и Google
  const site = process.env.APP_ORIGIN ?? "";
  const productLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: bath.title,
    description: bath.description || undefined,
    category: BATH_TYPES[bath.type as keyof typeof BATH_TYPES] ?? "Мобильная баня",
    image: bath.photos.slice(0, 5).map((id) => `${site}/api/media/${id}?w=1280`),
    brand: { "@type": "Brand", name: "Царь Гвидон" },
    offers: {
      "@type": "AggregateOffer",
      priceCurrency: "RUB",
      lowPrice: Math.min(bath.pricing.prices.day1, bath.pricing.prices.day3plus) / 100,
      highPrice: Math.max(bath.pricing.prices.day1, bath.pricing.prices.day3plus) / 100,
      availability: "https://schema.org/InStock",
      url: `${site}/baths/${bath.id}`,
    },
    ...(rating && rating.count > 0 ? { aggregateRating: { "@type": "AggregateRating", ratingValue: rating.avg, reviewCount: rating.count, bestRating: 5 } } : {}),
  };

  // Календарь: месяц доставки (или текущий).
  const ref = new Date((deliveryAt ?? new Date()).getTime() + 3 * 3_600_000);
  const year = ref.getUTCFullYear();
  const month = ref.getUTCMonth();
  const daysIn = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const firstWd = (new Date(Date.UTC(year, month, 1)).getUTCDay() + 6) % 7;
  const dayStart = (d: number) => Date.UTC(year, month, d) - 3 * 3_600_000;
  const busyDay = (d: number) => bath.busy.some((b) => new Date(b.from).getTime() < dayStart(d + 1) && new Date(b.to).getTime() > dayStart(d));
  const mineDay = (d: number) => Boolean(deliveryAt && pickupAt && deliveryAt.getTime() < dayStart(d + 1) && pickupAt.getTime() > dayStart(d));
  const busyCount = Array.from({ length: daysIn }, (_, i) => i + 1).filter(busyDay).length;

  const windows = bath.pricing.windows;
  const from = windows.length ? Math.min(...windows.map((w) => w.from)) : null;
  const to = windows.length ? Math.max(...windows.map((w) => w.to)) : null;
  const t = bath.pricing.tariff;
  // Свёрнутый «Что внутри»: сколько отмечено и первые пункты — чтобы было понятно, что раскрывать
  const insideOn = (Object.entries(CHECKLIST) as [ChecklistGroup, (typeof CHECKLIST)[ChecklistGroup]][]).flatMap(([g, def]) => Object.entries(def.items).filter(([k]) => k in (bath.checklist[g] ?? {})).map(([, name]) => name));
  const insideOff = (Object.entries(CHECKLIST) as [ChecklistGroup, (typeof CHECKLIST)[ChecklistGroup]][]).flatMap(([g, def]) => Object.entries(def.items).filter(([k]) => !(k in (bath.checklist[g] ?? {}))).map(([, name]) => name));
  const insideSummary = insideOn.length > 0 ? `${insideOn.slice(0, 3).join(", ")}${insideOn.length > 3 ? ` и ещё ${insideOn.length - 3}` : ""}` : "Владелец ещё не заполнил";
  const deliveryRule = bath.radiusKm
    ? [`до ${bath.radiusKm} км`, t.pricePerKm ? `${rub(t.pricePerKm)}/км` : null, from !== null && to !== null ? `привоз с ${formatHHMM(from)} до ${formatHHMM(to)}` : null].filter(Boolean).join(", ")
    : "только самовывоз";
  const c = DEFAULT_SETTINGS.cancellation;

  const back = `/search?${toParams(q)}`;
  const checkoutBase = `/checkout?bath=${bath.id}&${toParams(q)}`;
  const brandOffers: BrandOffer[] =
    offer && deliveryAt && pickupAt
      ? (await publicBrand(bath.ownerId, { from: deliveryAt, to: pickupAt })).map((b) => ({ code: b.code, tag: b.tag, title: b.title, branding: b.branding, rent: b.rent, free: b.free ?? 0, freeFrom: b.freeFrom ? dayMon(b.freeFrom) : null }))
      : [];
  const photos = bath.photos;
  const tiles = photos.slice(1, 5);

  return (
    <main className="p-Sauna" style={{ fontFamily: "var(--font-manrope), sans-serif", color: "#15263b", background: "#ffffff", paddingBottom: "64px" }}>
      <JsonLd data={productLd} />
      <div style={{ maxWidth: "1240px", margin: "0 auto", padding: "14px 24px 0" }}>
        <a href={back} style={{ fontSize: "14px", fontWeight: 700 }}>
          ← К результатам поиска
        </a>
      </div>
      <CartProvider>
        <div style={{ maxWidth: "1240px", margin: "0 auto", padding: "24px 24px 0" }}>
          <div data-testid="bath-photos" style={{ display: "grid", gridTemplateColumns: photos.length > 1 ? "2fr 1fr 1fr" : "1fr", gridTemplateRows: "200px 200px", gap: "8px", borderRadius: "20px", overflow: "hidden" }}>
            {photos.length === 0 ? (
              <div className="ph" style={{ gridRow: "span 2" }}>
                Фото появятся после модерации
              </div>
            ) : (
              <a href={`/api/media/${photos[0]}?w=1600`} target="_blank" rel="noopener" style={{ gridRow: "span 2", display: "block", background: "#ece3d3" }}>
                <img src={`/api/media/${photos[0]}?w=1280`} alt={`${bath.title}, фото 1`} fetchPriority="high" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
              </a>
            )}
            {tiles.map((id, i) => (
              <a key={id} href={`/api/media/${id}?w=1600`} target="_blank" rel="noopener" style={{ position: "relative", display: "block", background: "#ece3d3", gridColumn: tiles.length === 1 ? "span 2" : undefined, gridRow: tiles.length === 1 ? "span 2" : tiles.length === 2 ? "span 2" : undefined }}>
                <img src={`/api/media/${id}?w=640`} alt={`${bath.title}, фото ${i + 2}`} loading="lazy" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
                {i === tiles.length - 1 && photos.length > 5 && (
                  <span style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(12,22,36,.55)", color: "#f3e9d8", font: "700 12px var(--font-manrope)", letterSpacing: ".08em" }}>ЕЩЁ {photos.length - 5} ФОТО</span>
                )}
              </a>
            ))}
            {photos.slice(5).map((id, i) => (
              <img key={id} src={`/api/media/${id}?w=640`} alt={`${bath.title}, фото ${i + 6}`} loading="lazy" hidden />
            ))}
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: "40px", marginTop: "28px", alignItems: "flex-start" }}>
            <div style={{ flex: "999 1 600px", minWidth: 0, display: "flex", flexDirection: "column", gap: "24px" }}>
              <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                  {bath.owner.tariff === "brand" && <span style={{ padding: "4px 10px", borderRadius: "8px", background: "#c9962f", font: "800 11px var(--font-manrope)", letterSpacing: ".1em" }}>ЦАРЬ ГВИДОН</span>}
                  {bath.owner.verified && <span style={{ padding: "4px 10px", borderRadius: "8px", background: "#e5f4e4", color: "#3e6a4a", font: "800 11px var(--font-manrope)", letterSpacing: ".1em" }}>✓ ВЛАДЕЛЕЦ ПРОВЕРЕН</span>}
                </div>
                <h1 style={{ margin: 0, fontSize: "32px", lineHeight: "40px", fontWeight: 800 }}>{bath.title}</h1>
                <span style={{ fontSize: "16px", color: "#5a4a3c" }}>
                  {[BATH_TYPES[bath.type as keyof typeof BATH_TYPES], city ? `база: ${city}` : null, km !== null ? `${Math.round(km)} км от вашего адреса` : null].filter(Boolean).join(" · ")}
                </span>
                {bath.description && <p style={{ margin: "4px 0 0", fontSize: "16px", lineHeight: "26px", whiteSpace: "pre-line" }}>{bath.description}</p>}
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: "10px" }} data-testid="bath-rating">
                <div style={{ padding: "14px 16px", borderRadius: "12px", border: "1.5px solid #e6e0d6", display: "flex", flexDirection: "column", gap: "2px" }}>
                  <span style={{ fontSize: "24px", fontWeight: 800 }}>{rating ? `★ ${rating.avg.toFixed(1).replace(".", ",")}` : "★ —"}</span>
                  <span style={{ fontSize: "12px", color: "#5a4a3c" }}>рейтинг</span>
                </div>
                <div style={{ padding: "14px 16px", borderRadius: "12px", border: "1.5px solid #e6e0d6", display: "flex", flexDirection: "column", gap: "2px" }}>
                  <span style={{ fontSize: "24px", fontWeight: 800 }}>{rating?.count ?? 0}</span>
                  <span style={{ fontSize: "12px", color: "#5a4a3c" }}>{plural(rating?.count ?? 0, "отзыв", "отзыва", "отзывов")} после заказов</span>
                </div>
                <div style={{ padding: "14px 16px", borderRadius: "12px", border: "1.5px solid #e6e0d6", display: "flex", flexDirection: "column", gap: "2px" }}>
                  <span style={{ fontSize: "24px", fontWeight: 800 }}>{bath.year ?? "—"}</span>
                  <span style={{ fontSize: "12px", color: "#5a4a3c" }}>год производства</span>
                </div>
                <div style={{ padding: "14px 16px", borderRadius: "12px", border: "1.5px solid #c9962f", background: "#fbf3e0", display: "flex", flexDirection: "column", gap: "2px" }}>
                  <span style={{ fontSize: "24px", fontWeight: 800 }}>{bath.steamCount}</span>
                  <span style={{ fontSize: "12px", color: "#5a4a3c" }}>парений через «Царь Гвидон»</span>
                </div>
              </div>

              <details className="box gv-fold" data-testid="inside" style={{ padding: "16px 20px" }}>
                <summary style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", flexWrap: "wrap", cursor: "pointer", listStyle: "none" }}>
                  <span style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
                    <h2 style={{ margin: 0, fontSize: "18px", fontWeight: 800 }}>Что внутри</h2>
                    <span style={{ fontSize: "12px", lineHeight: "16px", color: "#5a4a3c" }}>{insideSummary}</span>
                  </span>
                  <span className="gv-fold-btn" aria-hidden="true">
                    <span className="gv-fold-closed">Раскрыть ▾</span>
                    <span className="gv-fold-open">Свернуть ▴</span>
                  </span>
                </summary>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))", gap: "12px 20px", marginTop: "12px" }} data-testid="checklist">
                  {(Object.entries(CHECKLIST) as [ChecklistGroup, (typeof CHECKLIST)[ChecklistGroup]][]).map(([g, def]) => {
                    const have = bath.checklist[g] ?? {};
                    const rows: { name: string; val: string; on: boolean }[] = [
                      ...(g === "main"
                        ? [
                            { name: "Тип", val: [BATH_TYPES[bath.type as keyof typeof BATH_TYPES]?.toLowerCase(), bath.sizeText].filter(Boolean).join(", "), on: true },
                            ...(bath.capacity ? [{ name: "Вместимость", val: `до ${bath.capacity}`, on: true }] : []),
                          ]
                        : []),
                      ...Object.entries(def.items).map(([k, name]) => ({ name, val: have[k] ?? "", on: k in have })),
                    ];
                    const on = rows.filter((it) => it.on);
                    if (on.length === 0) return null;
                    return (
                      <div key={g} style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
                        <span style={{ fontSize: "11px", fontWeight: 800, letterSpacing: ".12em", color: "#7b3f22", marginBottom: "2px" }}>{def.title.toUpperCase()}</span>
                        {on.map((it) => (
                          <div key={it.name} style={{ display: "flex", gap: "6px", fontSize: "14px", lineHeight: "18px" }}>
                            <span style={{ width: "12px", fontWeight: 800, color: "#3e6a4a" }}>✓</span>
                            <span style={{ flex: 1 }}>{it.name}</span>
                            {it.val && <span style={{ color: "#5a4a3c", fontSize: "12px" }}>{it.val}</span>}
                          </div>
                        ))}
                      </div>
                    );
                  })}
                </div>
                {insideOff.length > 0 && (
                  <p style={{ margin: "10px 0 0", fontSize: "12px", lineHeight: "16px", color: "#6f6a64" }}>
                    Нет: {insideOff.join(", ").toLowerCase()} · заполняет владелец
                  </p>
                )}
              </details>

              {bath.kit.length > 0 && (
                <div className="box" style={{ padding: "16px 20px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: "12px", marginBottom: "10px", flexWrap: "wrap" }}>
                    <h2 style={{ margin: 0, fontSize: "18px", fontWeight: 800 }}>Входит в комплект</h2>
                    <span style={{ fontSize: "12px", color: "#5a4a3c" }}>бесплатно, уже в цене · больше — в «Добавить к заказу»</span>
                  </div>
                  <ul style={{ display: "flex", flexWrap: "wrap", gap: "6px", margin: 0, padding: 0, listStyle: "none" }} data-testid="kit">
                    {bath.kit.map((k) => (
                      <li key={k.item} title={k.note || undefined} style={{ display: "inline-flex", gap: "6px", alignItems: "baseline", padding: "6px 12px", borderRadius: "999px", background: "#f6f3ee", border: "1px solid #e6e0d6", fontSize: "14px", lineHeight: "18px" }}>
                        <strong style={{ color: "#9a5b34", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{k.qty}</strong>
                        <span>{k.label}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: "16px", alignItems: "stretch" }} data-testid="calendar-map-row">
              <div className="box">
                <h2 style={{ margin: "0 0 10px", fontSize: "18px", fontWeight: 800 }}>Занятость в {MONTHS[month]}</h2>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))", gap: "4px" }} data-testid="busy-calendar">
                  {["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"].map((d) => (
                    <span key={d} className="day" style={{ color: "#5a4a3c", height: "24px" }}>
                      {d}
                    </span>
                  ))}
                  {Array.from({ length: firstWd }, (_, i) => (
                    <span key={`e${i}`} className="day" />
                  ))}
                  {Array.from({ length: daysIn }, (_, i) => i + 1).map((d) => {
                    const mine = mineDay(d);
                    const b = !mine && busyDay(d);
                    return (
                      <span key={d} className="day" style={{ background: mine ? "#c9962f" : b ? "#e6e0d6" : "#ffffff", color: b ? "#57524c" : "#15263b", textDecoration: b ? "line-through" : "none" }} aria-label={`${d} ${MONTHS_GEN[month]}${mine ? ", ваши даты" : b ? ", занято" : ""}`}>
                        {d}
                      </span>
                    );
                  })}
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "16px", marginTop: "12px", fontSize: "14px", color: "#5a4a3c" }}>
                  <span>
                    <span style={{ display: "inline-block", width: "12px", height: "12px", borderRadius: "8px", background: "#c9962f" }} /> ваши даты
                  </span>
                  <span>
                    <span style={{ display: "inline-block", width: "12px", height: "12px", borderRadius: "8px", background: "#e6e0d6" }} /> занято
                  </span>
                  <span>
                    В {MONTHS[month]} занята {busyCount} {plural(busyCount, "день", "дня", "дней")} из {daysIn}
                  </span>
                </div>
              </div>

              {bath.point && (
                <div className="box">
                  <h2 style={{ margin: "0 0 10px", fontSize: "18px", fontWeight: 800 }}>Откуда привезут баню</h2>
                  <div style={{ borderRadius: "12px", overflow: "hidden" }}>
                    <OsmMap
                      height={280}
                      testId="bath-zone-map"
                      ariaLabel={`Карта: стоянка бани${bath.radiusKm ? ` и зона доставки ${bath.radiusKm} км` : ""}`}
                      circles={bath.radiusKm ? [{ id: "zone", lat: Math.round(bath.point.lat * 100) / 100, lng: Math.round(bath.point.lng * 100) / 100, radiusKm: bath.radiusKm }] : []}
                      markers={[
                        { id: "base", kind: "bath", lat: Math.round(bath.point.lat * 100) / 100, lng: Math.round(bath.point.lng * 100) / 100, caption: city ?? "Стоянка", primary: true },
                        ...(point && !q.self ? [{ id: "home", kind: "home" as const, lat: point.lat, lng: point.lng, caption: q.addr || "Ваш адрес" }] : []),
                      ]}
                      lines={point && !q.self ? [{ id: "way", from: { lat: Math.round(bath.point.lat * 100) / 100, lng: Math.round(bath.point.lng * 100) / 100 }, to: point, label: km !== null ? `${Math.round(km)} км` : undefined, primary: true }] : []}
                    />
                  </div>
                  <span style={{ fontSize: "12px", color: "#5a4a3c" }}>Стоянка показана примерно, с точностью до километра. Пунктир — зона, куда владелец возит баню.</span>
                </div>
              )}
              </div>

              <div className="box" style={{ padding: "16px 20px" }}>
                <h2 style={{ margin: "0 0 10px", fontSize: "18px", fontWeight: 800 }}>Правила владельца</h2>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: "8px" }} id="rules" data-testid="owner-rules">
                  <div style={{ display: "flex", flexDirection: "column", gap: "2px", padding: "10px 12px", borderRadius: "12px", background: "#ffffff" }}>
                    <span style={{ fontSize: "12px", lineHeight: "16px", color: "#5a4a3c" }}>Доставка</span>
                    <strong style={{ fontSize: "14px", lineHeight: "19px", fontWeight: 700 }}>{deliveryRule}</strong>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: "2px", padding: "10px 12px", borderRadius: "12px", background: "#ffffff" }}>
                    <span style={{ fontSize: "12px", lineHeight: "16px", color: "#5a4a3c" }}>Самовывоз</span>
                    <strong style={{ fontSize: "14px", lineHeight: "19px", fontWeight: 700 }}>{bath.pricing.selfPickup ? "можно, нужен фаркоп" : "нет"}</strong>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: "2px", padding: "10px 12px", borderRadius: "12px", background: "#ffffff" }}>
                    <span style={{ fontSize: "12px", lineHeight: "16px", color: "#5a4a3c" }}>Залог</span>
                    <strong style={{ fontSize: "14px", lineHeight: "19px", fontWeight: 700 }}>{rub(bath.pricing.deposit)} — заморозим и вернём после сдачи</strong>
                  </div>
                  {bath.cleaningFee > 0 && (
                  <div style={{ display: "flex", flexDirection: "column", gap: "2px", padding: "10px 12px", borderRadius: "12px", background: "#ffffff" }}>
                    <span style={{ fontSize: "12px", lineHeight: "16px", color: "#5a4a3c" }}>Если сдать баню грязной</span>
                    <strong style={{ fontSize: "14px", lineHeight: "19px", fontWeight: 700 }}>удержим {rub(bath.cleaningFee)} из залога</strong>
                  </div>
                  )}
                  <div style={{ display: "flex", flexDirection: "column", gap: "2px", padding: "10px 12px", borderRadius: "12px", background: "#ffffff", gridColumn: "1 / -1" }}>
                    <span style={{ fontSize: "12px", lineHeight: "16px", color: "#5a4a3c" }}>Отмена</span>
                    <strong style={{ fontSize: "14px", lineHeight: "19px", fontWeight: 700 }}>бесплатно за {c.freeBeforeHours} ч · за {c.freeBeforeHours}–{c.lateBeforeHours} ч −{c.midRetainBp / 100} % · менее {c.lateBeforeHours} ч −{c.lateRetainBp / 100} %</strong>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: "2px", padding: "10px 12px", borderRadius: "12px", background: "#ffffff" }}>
                    <span style={{ fontSize: "12px", lineHeight: "16px", color: "#5a4a3c" }}>Телефон владельца</span>
                    <strong style={{ fontSize: "14px", lineHeight: "19px", fontWeight: 700 }}>откроется за {DEFAULT_SETTINGS.timers.phonesOpenBeforeHours} ч до доставки</strong>
                  </div>
                  {bath.reviewGift && GIFT[bath.reviewGift] && (
                  <div style={{ display: "flex", flexDirection: "column", gap: "2px", padding: "10px 12px", borderRadius: "12px", background: "#ffffff" }}>
                    <span style={{ fontSize: "12px", lineHeight: "16px", color: "#5a4a3c" }}>Подарок за отзыв</span>
                    <strong style={{ fontSize: "14px", lineHeight: "19px", fontWeight: 700 }}>{GIFT[bath.reviewGift]}</strong>
                  </div>
                  )}
                  {bath.rules && (
                  <div style={{ display: "flex", flexDirection: "column", gap: "2px", padding: "10px 12px", borderRadius: "12px", background: "#ffffff", gridColumn: "1 / -1" }}>
                    <span style={{ fontSize: "12px", lineHeight: "16px", color: "#5a4a3c" }}>Ещё от владельца</span>
                    <strong style={{ fontSize: "14px", lineHeight: "19px", whiteSpace: "pre-line", fontWeight: 700 }}>{bath.rules}</strong>
                  </div>
                  )}
                </div>
              </div>

              {alsoOptions.length > 0 && (
                <div className="box">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: "12px", marginBottom: "12px", flexWrap: "wrap" }}>
                    <h2 className="h2" style={{ margin: 0 }}>
                      Ещё у этого владельца
                    </h2>
                    <span style={{ fontSize: "12px", color: "#5a4a3c" }}>на те же даты · привезут одним рейсом с баней</span>
                  </div>
                  <AlsoCards options={alsoOptions} />
                </div>
              )}

            </div>

            <aside style={{ flex: "1 1 360px", minWidth: "300px", position: "sticky", top: "16px" }} aria-label="Бронирование">
              {offer && deliveryAt && pickupAt ? (
                <BathCart
                  bathTitle={bath.title}
                  offer={offer}
                  extras={bath.extras}
                  alsoOptions={alsoOptions}
                  dates={{ from: shortDt(deliveryAt), to: shortDt(pickupAt), addr: q.self ? "самовывоз со стоянки владельца" : q.addr || "ваш адрес" }}
                  checkoutBase={checkoutBase}
                  brand={brandOffers}
                />
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: "14px", padding: "24px", borderRadius: "20px", background: "#f6f3ee", boxShadow: "0 1px 2px rgba(21,38,59,.08), 0 6px 20px rgba(21,38,59,.08)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                    <span style={{ fontSize: "28px", fontWeight: 800 }}>от {rub(bath.pricing.prices.day3plus)}</span>
                    <span style={{ fontSize: "14px", color: "#5a4a3c" }}>за сутки</span>
                  </div>
                  {offerError && (
                    <p role="alert" data-testid="offer-error" style={{ margin: 0, padding: "8px 12px", borderRadius: "12px", background: "#f9eeda", color: "#7b5a12", fontSize: "14px", fontWeight: 600 }}>
                      {offerError}
                    </p>
                  )}
                  <span style={{ fontSize: "14px", color: "#5a4a3c" }}>Укажите даты и адрес — посчитаем итог с доставкой.</span>
                  <DatesForm bathId={bath.id} q={q} />
                </div>
              )}
            </aside>
          </div>
              {reviews.length > 0 && (
                <div className="box" style={{ marginTop: "24px" }}>
                  <h2 className="h2">Отзывы{rating ? ` · ★ ${rating.avg.toFixed(1).replace(".", ",")}` : ""}</h2>
                  <div style={{ display: "flex", flexDirection: "column", gap: "16px" }} data-testid="reviews">
                    {reviews.map((r) => {
                      const d = new Date(r.createdAt.getTime() + 3 * 3_600_000);
                      return (
                        <div key={r.id} style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                          <span style={{ fontSize: "14px", color: "#5a4a3c" }}>
                            {r.author} · {MONTHS_NOM[d.getUTCMonth()]} {d.getUTCFullYear()} · <span style={{ color: "#c9962f" }}>{"★".repeat(r.rating)}</span>
                            <span style={{ color: "#c9b9a3" }}>{"★".repeat(5 - r.rating)}</span> · заказ подтверждён
                          </span>
                          {r.text && <span style={{ lineHeight: "24px" }}>{r.text}</span>}
                          {r.reply && <span style={{ marginTop: "4px", paddingLeft: "12px", borderLeft: "2px solid #c9962f", color: "#5a4a3c", fontSize: "14px" }}>Владелец: {r.reply}</span>}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
        </div>
      </CartProvider>
    </main>
  );
}
