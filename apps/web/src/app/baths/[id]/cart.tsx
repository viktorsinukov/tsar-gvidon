"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { rub } from "@/lib/format";

export interface CartExtra {
  id: string;
  category: string;
  title: string;
  note: string | null;
  price: number;
}

/** Фирменный доп «★» владельца со свободным количеством на выбранные даты. */
export interface BrandOffer {
  code: string;
  tag: string;
  title: string;
  branding: string;
  rent: number;
  free: number;
  freeFrom: string | null;
}

export interface AlsoOption {
  id: string;
  title: string;
  type: string;
  sub: string;
  photo: string | null;
  rentLabel: string;
  rent: number;
  delivery: number;
  deposit: number;
  total: number;
}

export interface Offer {
  total: number;
  rental: number;
  rentLabel: string;
  delivery: number;
  deliveryLabel: string;
  deposit: number;
  periodLabel: string;
}

interface Bather {
  h: number;
  a: number;
  k: number;
  sent: boolean;
}

interface CartState {
  qty: Record<string, number>;
  setQty: (id: string, n: number) => void;
  also: Record<string, boolean>;
  toggleAlso: (id: string) => void;
  bather: Bather;
  setBather: (b: Partial<Bather>) => void;
}

const Ctx = createContext<CartState | null>(null);

/** Общая корзина карточки бани: допы, «ещё у этого владельца» и заявка на банщика. */
export function CartProvider({ children }: { children: ReactNode }) {
  const [qty, setQ] = useState<Record<string, number>>({});
  const [also, setAlso] = useState<Record<string, boolean>>({});
  const [bather, setB] = useState<Bather>({ h: 2, a: 4, k: 0, sent: false });
  const value = useMemo<CartState>(
    () => ({
      qty,
      setQty: (id, n) => setQ((q) => ({ ...q, [id]: Math.max(0, Math.min(20, n)) })),
      also,
      toggleAlso: (id) => setAlso((a) => ({ ...a, [id]: !a[id] })),
      bather,
      setBather: (b) => setB((x) => ({ ...x, ...b })),
    }),
    [qty, also, bather],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

function useCart(): CartState {
  const c = useContext(Ctx);
  if (!c) throw new Error("CartProvider missing");
  return c;
}

/** «Ещё у этого владельца»: чан, купель или вторая баня на те же даты — одним рейсом. */
export function AlsoCards({ options }: { options: AlsoOption[] }) {
  const { also, toggleAlso } = useCart();
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "12px" }} data-testid="also-cards">
      {options.map((x) => {
        const on = Boolean(also[x.id]);
        return (
          <div key={x.id} style={{ display: "flex", flexDirection: "column", gap: "10px", padding: "14px", borderRadius: "14px", background: "#ffffff", border: `2px solid ${on ? "#c9962f" : "#e2e5ea"}` }}>
            <div style={{ display: "flex", gap: "12px", alignItems: "center" }}>
              {x.photo ? (
                // eslint-disable-next-line @next/next/no-img-element -- фото отдаёт наш API с ресайзом
                <img src={x.photo} alt={x.title} style={{ width: "96px", height: "64px", borderRadius: "10px", objectFit: "cover", flex: "none" }} />
              ) : (
                <div className="ph" style={{ width: "96px", height: "64px", borderRadius: "10px", flex: "none" }}>
                  {x.type}
                </div>
              )}
              <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
                <strong style={{ fontSize: "16px" }}>{x.title}</strong>
                <span style={{ fontSize: "12px", color: "#5a4a3c" }}>{x.sub}</span>
              </div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "13px" }}>
              <div className="row" style={{ fontSize: "13px" }}>
                <span>Аренда, {x.rentLabel}</span>
                <span>{rub(x.rent)}</span>
              </div>
              <div className="row" style={{ fontSize: "13px" }}>
                <span>Доставка и забор</span>
                <span>{rub(x.delivery)}</span>
              </div>
              <div className="row" style={{ fontSize: "13px", color: "#3e6a4a", fontWeight: 700 }}>
                <span>Залог — заморозим</span>
                <span>{rub(x.deposit)}</span>
              </div>
              <div className="row" style={{ fontSize: "15px", fontWeight: 800, paddingTop: "6px", borderTop: "1px solid #e2e5ea" }}>
                <span>Итого к оплате</span>
                <span>{rub(x.total)}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => toggleAlso(x.id)}
              aria-pressed={on}
              style={{ minHeight: "44px", borderRadius: "10px", border: on ? "1.5px solid #c9962f" : 0, background: on ? "#fbf3e0" : "#c9962f", font: "800 14px var(--font-manrope)", color: "#15263b", cursor: "pointer" }}
            >
              {on ? "✓ В корзине — убрать" : `Заказать · ${rub(x.total)}`}
            </button>
          </div>
        );
      })}
    </div>
  );
}

const CAT_TABS: { id: string; label: string; note: string }[] = [
  { id: "brooms", label: "Веники", note: "Привезут запаренными или сухими — как попросите. Можно взять несколько разных." },
  { id: "herbs_oils", label: "Травы и масла", note: "Для пара на камни, запарок и обливаний." },
  { id: "textile", label: "Текстиль", note: "Всё после стирки, упаковано. Возвращаете вместе с баней." },
  { id: "tub", label: "Чан и купель", note: "Если заказали чан или купель у этого владельца." },
  { id: "firewood_site", label: "Дрова и площадка", note: "Чтобы было удобно на участке, где ничего нет." },
  { id: "tea", label: "Чай", note: "Привезут вместе с баней." },
];

/** Правая колонка карточки бани по прототипу «3. Карточка бани»: даты, допы по вкладкам, банщик, корзина. */
export function BathCart({
  bathTitle,
  offer,
  extras,
  alsoOptions,
  dates,
  checkoutBase,
  brand = [],
}: {
  bathTitle: string;
  offer: Offer;
  extras: CartExtra[];
  brand?: BrandOffer[];
  alsoOptions: AlsoOption[];
  dates: { from: string; to: string; addr: string };
  checkoutBase: string;
}) {
  const { qty, setQty, also, bather, setBather } = useCart();
  const tabs = [
    ...(brand.length ? [{ id: "brand", label: "★ Фирменные", note: "Фирменный инвентарь «Царь Гвидон» — общий для всех бань владельца. Если вещь уже у другого клиента, покажем, с какого числа она свободна." }] : []),
    ...CAT_TABS.filter((t) => extras.some((e) => e.category === t.id)),
    { id: "bather", label: "Банщик", note: "Банщик — отдельный мастер с анкетой и отзывами. Выберите, на сколько часов и для скольких гостей он нужен." }];
  const [tab, setTab] = useState(tabs[0]?.id ?? "bather");
  const cur = tabs.find((t) => t.id === tab) ?? tabs[0]!;
  const chosen = extras.filter((e) => (qty[e.id] ?? 0) > 0);
  const alsoOn = alsoOptions.filter((x) => also[x.id]);
  const bq = (code: string) => qty[`brand:${code}`] ?? 0;
  const brandOn = brand.filter((b) => bq(b.code) > 0);
  const pay = offer.total + chosen.reduce((s, e) => s + e.price * (qty[e.id] ?? 0), 0) + brandOn.reduce((s, b) => s + b.rent * bq(b.code), 0) + alsoOn.reduce((s, x) => s + x.total, 0);
  const dep = offer.deposit + alsoOn.reduce((s, x) => s + x.deposit, 0);
  const positions = 1 + alsoOn.length;
  const ex = chosen.map((e) => `${e.id}:${qty[e.id]}`).join(",");
  const br = brandOn.map((b) => `${b.code}:${bq(b.code)}`).join(",");
  const href = `${checkoutBase}${ex ? `&ex=${encodeURIComponent(ex)}` : ""}${br ? `&br=${encodeURIComponent(br)}` : ""}${alsoOn.length ? `&also=${alsoOn.map((x) => x.id).join(",")}` : ""}${bather.sent ? `&bather=${bather.h}-${bather.a}-${bather.k}` : ""}`;
  const fieldBox = { display: "flex", flexDirection: "column", gap: "2px", padding: "8px 12px", borderRadius: "10px", background: "#ffffff", font: "800 11px var(--font-manrope)", letterSpacing: ".12em", color: "#5a4a3c" } as const;
  const fieldVal = { font: "600 14px var(--font-manrope)", color: "#15263b", letterSpacing: "normal" } as const;
  const opt = (on: boolean) => ({ flex: "none", minWidth: "40px", height: "40px", padding: "0 10px", borderRadius: "10px", border: `1.5px solid ${on ? "#15263b" : "#e2e5ea"}`, background: on ? "#15263b" : "#ffffff", font: "800 14px var(--font-manrope)", color: on ? "#ffffff" : "#15263b", cursor: "pointer" }) as const;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "14px", padding: "24px", borderRadius: "20px", background: "#f4f5f7", boxShadow: "0 1px 2px rgba(21,38,59,.08), 0 6px 20px rgba(21,38,59,.08)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
        <span style={{ fontSize: "28px", fontWeight: 800 }} data-testid="offer-total">
          {rub(pay)}
        </span>
        <span style={{ fontSize: "13px", color: "#5a4a3c" }}>итого за {offer.periodLabel}</span>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px" }}>
        <div style={fieldBox}>
          ПРИВЕЗТИ<span style={fieldVal}>{dates.from}</span>
        </div>
        <div style={fieldBox}>
          ЗАБРАТЬ<span style={fieldVal}>{dates.to}</span>
        </div>
        <div style={{ ...fieldBox, gridColumn: "span 2" }}>
          АДРЕС<span style={fieldVal}>{dates.addr}</span>
        </div>
      </div>

      <fieldset style={{ border: 0, margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: "8px" }}>
        <legend style={{ fontWeight: 800, fontSize: "14px", marginBottom: "6px" }}>Добавить к заказу</legend>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "4px" }} role="tablist" aria-label="Допы по видам">
          {tabs.map((t) => {
            const on = t.id === tab;
            const n = t.id === "bather" ? (bather.sent ? 1 : 0) : t.id === "brand" ? brandOn.length : extras.filter((e) => e.category === t.id && (qty[e.id] ?? 0) > 0).length;
            return (
              <button key={t.id} type="button" role="tab" aria-selected={on} onClick={() => setTab(t.id)} style={{ minHeight: "30px", padding: "0 10px", borderRadius: "999px", border: `1.5px solid ${on ? "#15263b" : "#e2e5ea"}`, background: on ? "#15263b" : "#ffffff", font: "700 12px var(--font-manrope)", color: on ? "#ffffff" : "#15263b", cursor: "pointer" }}>
                {t.label}
                {n > 0 && <span style={{ color: "#c9962f" }}> · {n}</span>}
              </button>
            );
          })}
        </div>
        <span style={{ fontSize: "12px", lineHeight: "16px", color: "#5a4a3c" }}>{cur.note}</span>
        {tab === "bather" ? (
          <div style={{ display: "flex", flexDirection: "column", gap: "10px", background: "#ffffff", borderRadius: "12px", padding: "12px" }} data-testid="bather-form">
            {(
              [
                ["СКОЛЬКО ЧАСОВ НУЖЕН БАНЩИК", "h", [1, 2, 3, 4, 5, 6, 8], (v: number) => `${v} ч`],
                ["ВЗРОСЛЫХ", "a", [1, 2, 3, 4, 5, 6, 7, 8], (v: number) => String(v)],
                ["ДЕТЕЙ", "k", [0, 1, 2, 3, 4], (v: number) => String(v)],
              ] as const
            ).map(([label, key, vals, fmt]) => (
              <div key={key} style={{ display: "flex", flexDirection: "column", gap: "6px" }} role="group" aria-label={label}>
                <span style={{ font: "800 11px var(--font-manrope)", letterSpacing: ".12em", color: "#5a4a3c" }}>{label}</span>
                <div style={{ display: "flex", gap: "6px", overflowX: "auto", paddingBottom: "2px" }}>
                  {vals.map((v) => (
                    <button key={v} type="button" aria-pressed={bather[key] === v} onClick={() => setBather({ [key]: v, sent: false })} style={opt(bather[key] === v)}>
                      {fmt(v)}
                    </button>
                  ))}
                </div>
              </div>
            ))}
            <div style={{ display: "flex", flexDirection: "column", gap: "6px", padding: "10px 12px", borderRadius: "10px", background: "#f4f5f7", fontSize: "12px", lineHeight: "17px" }}>
              <strong style={{ fontSize: "13px" }}>Как это работает</strong>
              <span>
                <b>1.</b> Вы оставляете заявку — цену сейчас не платите.
              </span>
              <span>
                <b>2.</b> Мы находим банщика рядом. Он изучает заявку и присылает свой прайс в ваш личный кабинет.
              </span>
              <span>
                <b>3.</b> Обсуждаете детали в чате внутри сервиса. Телефонов и звонков нет — вся переписка только через «Царь Гвидон».
              </span>
              <span>
                <b>4.</b> Согласны с ценой — утверждаете и оплачиваете в личном кабинете. Не согласны — отклоняете, ничего не спишем.
              </span>
              <span style={{ color: "#7b3f22", fontWeight: 700 }}>Прямые договорённости и оплата банщику мимо сервиса запрещены.</span>
            </div>
            <button type="button" onClick={() => setBather({ sent: !bather.sent })} style={{ minHeight: "44px", borderRadius: "10px", border: bather.sent ? "1.5px solid #c9962f" : 0, background: bather.sent ? "#fbf3e0" : "#c9962f", font: "800 14px var(--font-manrope)", color: "#15263b", cursor: "pointer" }}>
              {bather.sent ? "✓ Заявка добавлена — отменить" : "Оставить заявку на банщика"}
            </button>
          </div>
        ) : tab === "brand" ? (
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }} data-testid="brand-tab">
            {brand.map((b) => {
              const n = bq(b.code);
              const none = b.free === 0;
              return (
                <div key={b.code} style={{ display: "flex", gap: "10px", alignItems: "center", padding: "10px", borderRadius: "12px", background: n > 0 ? "#fbf3e0" : "#ffffff", border: `1.5px solid ${n > 0 ? "#c9962f" : "#e2e5ea"}`, opacity: none ? 0.6 : 1 }}>
                  <div className="ph" style={{ width: "64px", height: "48px", flex: "none", fontSize: "11px" }}>
                    {b.tag}
                  </div>
                  <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: "2px", fontSize: "13px" }}>
                    <strong>{b.title}</strong>
                    <span style={{ fontSize: "11px", color: none ? "#b23a3a" : "#3e6a4a", fontWeight: 700 }}>{none ? `Занято на ваши даты${b.freeFrom ? ` · свободно с ${b.freeFrom}` : ""}` : `Свободно ${b.free} шт на ваши даты`}</span>
                  </div>
                  {n > 0 && (
                    <span style={{ display: "flex", alignItems: "center", gap: "2px" }}>
                      <button type="button" aria-label={`Убрать ${b.title}`} onClick={() => setQty(`brand:${b.code}`, n - 1)} style={{ width: "28px", height: "28px", borderRadius: "8px", border: "1.5px solid #e2e5ea", background: "#fff", cursor: "pointer" }}>
                        −
                      </button>
                      <span style={{ minWidth: "18px", textAlign: "center" }} data-testid={`qty-${b.title}`}>
                        {n}
                      </span>
                    </span>
                  )}
                  <button type="button" disabled={n >= b.free} aria-label={`Добавить ${b.title}`} onClick={() => setQty(`brand:${b.code}`, n + 1)} style={{ minWidth: "28px", height: "28px", borderRadius: "8px", border: "1.5px solid #e2e5ea", background: "#fff", cursor: n >= b.free ? "not-allowed" : "pointer", fontWeight: 800 }}>
                    +
                  </button>
                  <span style={{ fontWeight: 800, whiteSpace: "nowrap", fontSize: "13px" }}>{b.rent ? `+${rub(b.rent)}` : "в комплекте"}</span>
                </div>
              );
            })}
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", background: "#ffffff", borderRadius: "12px", padding: "4px 10px" }}>
            {extras
              .filter((e) => e.category === tab)
              .map((e) => {
                const n = qty[e.id] ?? 0;
                return (
                  <div key={e.id} style={{ display: "flex", alignItems: "center", gap: "10px", minHeight: "38px", padding: "4px 0", borderBottom: "1px solid #f4f5f7", font: "600 13px var(--font-manrope)" }}>
                    <label style={{ flex: 1, display: "flex", alignItems: "center", gap: "10px", cursor: "pointer" }}>
                      <input type="checkbox" checked={n > 0} onChange={() => setQty(e.id, n > 0 ? 0 : 1)} style={{ width: "18px", height: "18px", margin: 0, accentColor: "#15263b" }} />
                      <span style={{ display: "flex", flexDirection: "column" }}>
                        <span>{e.title}</span>
                        {e.note && <span style={{ fontSize: "11px", fontWeight: 500, color: "#5a4a3c" }}>{e.note}</span>}
                      </span>
                    </label>
                    {n > 0 && (
                      <span style={{ display: "flex", alignItems: "center", gap: "2px" }}>
                        <button type="button" aria-label={`Убрать ${e.title}`} onClick={() => setQty(e.id, n - 1)} style={{ width: "28px", height: "28px", borderRadius: "8px", border: "1.5px solid #e2e5ea", background: "#fff", cursor: "pointer" }}>
                          −
                        </button>
                        <span style={{ minWidth: "18px", textAlign: "center" }} data-testid={`qty-${e.title}`}>
                          {n}
                        </span>
                      </span>
                    )}
                    {n === 0 && (
                      <span hidden data-testid={`qty-${e.title}`}>
                        0
                      </span>
                    )}
                    <button type="button" aria-label={`Добавить ${e.title}`} onClick={() => setQty(e.id, n + 1)} style={{ minWidth: "28px", height: "28px", borderRadius: "8px", border: "1.5px solid #e2e5ea", background: "#fff", cursor: "pointer", fontWeight: 800 }}>
                      +
                    </button>
                    <span style={{ fontWeight: 800, whiteSpace: "nowrap" }}>+{rub(e.price)}</span>
                  </div>
                );
              })}
          </div>
        )}
        {tab !== "bather" && tab !== "brand" && <span style={{ fontSize: "11px", color: "#6f6a64" }}>Цены задаёт владелец бани.</span>}
      </fieldset>

      <div style={{ display: "flex", flexDirection: "column", gap: "6px", paddingTop: "12px", borderTop: "1px solid #e2e5ea", fontSize: "14px" }} data-testid="cart">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
          <span style={{ fontWeight: 800, fontSize: "14px" }}>Корзина</span>
          <span style={{ fontSize: "12px", color: "#5a4a3c" }}>
            {positions} {positions === 1 ? "позиция" : positions < 5 ? "позиции" : "позиций"}
          </span>
        </div>
        <span style={{ font: "800 11px var(--font-manrope)", letterSpacing: ".12em", color: "#7b3f22", marginTop: "4px" }}>{bathTitle.toUpperCase()}</span>
        <div className="row" style={{ fontSize: "14px" }}>
          <span>Аренда, {offer.rentLabel}</span>
          <span>{rub(offer.rental)}</span>
        </div>
        <div className="row" style={{ fontSize: "14px" }}>
          <span>{offer.deliveryLabel}</span>
          <span>{rub(offer.delivery)}</span>
        </div>
        {chosen.map((e) => (
          <div key={e.id} className="row" style={{ fontSize: "14px" }}>
            <span>
              {e.title}
              {(qty[e.id] ?? 0) > 1 ? ` × ${qty[e.id]}` : ""}
            </span>
            <span>{rub(e.price * (qty[e.id] ?? 0))}</span>
          </div>
        ))}
        {brandOn.map((b) => (
          <div key={b.code} className="row" style={{ fontSize: "14px" }}>
            <span>
              ★ {b.title}
              {bq(b.code) > 1 ? ` × ${bq(b.code)}` : ""}
            </span>
            <span>{rub(b.rent * bq(b.code))}</span>
          </div>
        ))}
        {bather.sent && (
          <div className="row" style={{ fontSize: "14px" }}>
            <span>
              Банщик: {bather.h} ч, {bather.a} взр.{bather.k ? `, ${bather.k} дет.` : ""} — заявка
            </span>
            <span>цена после согласования</span>
          </div>
        )}
        {alsoOn.map((x) => (
          <div key={x.id} style={{ display: "contents" }}>
            <span style={{ font: "800 11px var(--font-manrope)", letterSpacing: ".12em", color: "#7b3f22", marginTop: "6px" }}>{x.title.toUpperCase()}</span>
            <div className="row" style={{ fontSize: "14px" }}>
              <span>Аренда, {x.rentLabel}</span>
              <span>{rub(x.rent)}</span>
            </div>
            <div className="row" style={{ fontSize: "14px" }}>
              <span>Доставка и забор</span>
              <span>{rub(x.delivery)}</span>
            </div>
          </div>
        ))}
        <div className="row" style={{ fontSize: "16px", fontWeight: 800, paddingTop: "8px", borderTop: "1px solid #e2e5ea", marginTop: "4px" }}>
          <span>Спишем сейчас</span>
          <span>{rub(pay)}</span>
        </div>
        <div className="row" style={{ fontSize: "14px", color: "#3e6a4a", fontWeight: 700 }}>
          <span>Залог — заморозим на карте</span>
          <span>{rub(dep)}</span>
        </div>
      </div>
      <a href={href} style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "56px", borderRadius: "12px", background: "#c9962f", color: "#15263b", fontWeight: 800, fontSize: "17px", textDecoration: "none" }}>
        Заказать · {rub(pay)}
      </a>
      <span style={{ fontSize: "13px", lineHeight: "18px", color: "#5a4a3c", textAlign: "center" }}>Владелец подтвердит за 10 минут. Не подтвердит — подберём замену или вернём деньги.</span>
    </div>
  );
}
