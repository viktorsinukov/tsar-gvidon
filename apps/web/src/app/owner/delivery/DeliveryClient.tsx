"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { City } from "@gvidon/shared";
import { api } from "@/components/ui";

const rubR = (r: number) => `${r.toLocaleString("ru-RU")} ₽`;
const chip = (on: boolean) => ({ minHeight: "36px", padding: "0 12px", borderRadius: "10px", border: `1.5px solid ${on ? "#15263b" : "#e2e5ea"}`, background: on ? "#15263b" : "#ffffff", color: on ? "#ffffff" : "#15263b", font: "800 13px var(--font-manrope)", cursor: "pointer" }) as const;
const stepBtn = { width: "36px", height: "36px", borderRadius: "10px", border: "1.5px solid #e2e5ea", background: "#ffffff", font: "800 18px var(--font-manrope)", color: "#15263b", cursor: "pointer" } as const;
const valBox = { minWidth: "88px", height: "36px", display: "inline-flex", alignItems: "center", justifyContent: "center", borderRadius: "10px", border: "1.5px solid #15263b", font: "800 16px var(--font-manrope)" } as const;

/** Свои и наёмные водители (прототип 5.4). */
export function DriversBlock({ drivers, hired }: { drivers: { id: string; name: string; phone: string; onDuty: boolean; today: string }[]; hired: { id: string; number: number; bath: string; task: string; status: string; ok: boolean }[] }) {
  const router = useRouter();
  const [tab, setTab] = useState<"own" | "hired">("own");
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [err, setErr] = useState<string | null>(null);
  async function add() {
    setErr(null);
    const r = await api<{ error?: string }>("/api/owner/drivers", "POST", { name, phone });
    if (!r.ok) return setErr(r.data.error === "bad_phone" ? "Проверьте номер телефона." : "Не получилось добавить.");
    setName("");
    setPhone("");
    setAdding(false);
    router.refresh();
  }
  async function patch(id: string, body: Record<string, unknown>) {
    await api(`/api/owner/drivers/${id}`, "PATCH", body);
    router.refresh();
  }
  return (
    <section className="card" aria-label="Водители" data-testid="drivers-block">
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
        <div style={{ display: "flex", gap: "4px", padding: "4px", borderRadius: "12px", background: "#ffffff" }} role="tablist" aria-label="Водители">
          {(
            [
              ["own", `Свои водители · ${drivers.length}`],
              ["hired", "Наёмные водители"],
            ] as const
          ).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} style={{ minHeight: "38px", padding: "0 16px", borderRadius: "9px", border: 0, background: tab === id ? "#15263b" : "transparent", color: tab === id ? "#ffffff" : "#15263b", font: "800 14px var(--font-manrope)", cursor: "pointer" }}>
              {label}
            </button>
          ))}
        </div>
        {tab === "own" && (
          <button type="button" onClick={() => setAdding((a) => !a)} style={{ border: 0, background: "transparent", textDecoration: "underline", font: "800 14px var(--font-manrope)", color: "#15263b", cursor: "pointer" }}>
            + Добавить своего водителя
          </button>
        )}
      </div>
      {tab === "own" ? (
        <>
          {adding && (
            <form
              style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "flex-end" }}
              onSubmit={(e) => {
                e.preventDefault();
                void add();
              }}
            >
              <label className="f" style={{ flex: "1 1 200px" }}>
                ИМЯ ВОДИТЕЛЯ
                <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required />
              </label>
              <label className="f" style={{ flex: "1 1 200px" }}>
                ТЕЛЕФОН ВОДИТЕЛЯ
                <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="+7 900 000-00-00" required />
              </label>
              <button type="submit" className="pbtn dark">
                Сохранить водителя
              </button>
              {err && (
                <p role="alert" style={{ flexBasis: "100%", margin: 0, color: "#8a2c2c", fontWeight: 700 }}>
                  {err}
                </p>
              )}
            </form>
          )}
          {drivers.length === 0 && <p className="muted" style={{ margin: 0, fontSize: "14px" }}>Своих водителей пока нет.</p>}
          {drivers.map((d) => (
            <div key={d.id} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "10px 24px", padding: "12px 14px", borderRadius: "12px", background: "#ffffff", fontSize: "14px" }} data-testid="own-driver">
              <strong style={{ flex: "1 1 160px" }}>{d.name}</strong>
              <span style={{ flex: "1 1 140px" }} className="muted">
                {d.phone}
              </span>
              <span style={{ flex: "2 1 220px" }}>{d.today}</span>
              <button type="button" aria-label={`${d.onDuty ? "На линии" : "Выходной"}: ${d.name}`} onClick={() => void patch(d.id, { onDuty: !d.onDuty })} className={d.onDuty ? "pill ok" : "pill"} style={{ border: 0, cursor: "pointer" }}>
                {d.onDuty ? "на линии" : "выходной"}
              </button>
              <button type="button" aria-label={`Удалить водителя: ${d.name}`} onClick={() => void patch(d.id, { remove: true })} style={{ border: 0, background: "transparent", color: "#8a2c2c", textDecoration: "underline", font: "700 13px var(--font-manrope)", cursor: "pointer" }}>
                Удалить
              </button>
            </div>
          ))}
          <span style={{ fontSize: "12px", color: "#5a4a3c" }}>Свои водители получают задачи через вас, без комиссии и штрафов платформы. Назначить водителя на рейс — в «Заявках», в строке заказа.</span>
        </>
      ) : (
        <>
          {hired.length === 0 ? (
            <p className="muted" style={{ margin: 0, fontSize: "14px" }}>
              Водителей портала пока не искали. В «Заявках» выберите «🔍 Водитель портала» для доставки или забора — заявка уйдёт водителям рядом.
            </p>
          ) : (
            hired.map((h) => (
              <a key={h.id} href={`/owner/orders/${h.id}`} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "10px 24px", padding: "12px 14px", borderRadius: "12px", background: "#ffffff", fontSize: "14px", textDecoration: "none" }} data-testid="hired-trip">
                <strong>№{h.number}</strong>
                <span style={{ flex: "1 1 200px" }}>{h.bath}</span>
                <span style={{ flex: "1 1 200px" }}>{h.task}</span>
                <span className={h.ok ? "pill ok" : "pill wait"}>{h.status}</span>
              </a>
            ))
          )}
          <span style={{ fontSize: "12px", color: "#5a4a3c" }}>Водитель портала получает сумму, которую оплатил клиент, за вычетом комиссии платформы. Вы ничего не доплачиваете.</span>
        </>
      )}
    </section>
  );
}

export interface TariffState {
  pricePerKm: number;
  freeKm: number;
  tubDiscount: 0 | 25 | 50 | 100;
  radiusKm: number;
  returnTo: "base" | "home";
  returnAddress: string;
  baseAddress: string;
  hasBase: boolean;
}

/** «Тариф и зона доставки»: цена км, бесплатные км, чан тем же рейсом, калькулятор, стоянка, зона. */
export function TariffBlock({ initial, baths }: { initial: TariffState; baths: number }) {
  const router = useRouter();
  const [t, setT] = useState(initial);
  const [ex, setEx] = useState(21);
  const [base, setBase] = useState<{ address: string; lat: number; lng: number } | null>(null);
  const [addr, setAddr] = useState(initial.baseAddress);
  const [items, setItems] = useState<City[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const custom = ![20, 30, 50].includes(t.radiusKm);
  const paid = (d: number) => Math.max(0, d - t.freeKm);
  const bathCost = paid(ex) * 2 * t.pricePerKm;
  const chanCost = Math.round((bathCost * (100 - t.tubDiscount)) / 100);
  const set = (p: Partial<TariffState>) => {
    setMsg(null);
    setT((x) => ({ ...x, ...p }));
  };

  async function save() {
    setMsg(null);
    const r = await api<{ error?: string; baths?: number }>("/api/owner/delivery", "PATCH", { pricePerKm: t.pricePerKm, freeKm: t.freeKm, tubDiscount: t.tubDiscount, radiusKm: t.radiusKm, returnTo: t.returnTo, returnAddress: t.returnAddress, base });
    setMsg(r.ok ? { ok: true, text: `Сохранено для всех бань (${r.data.baths ?? baths}). Клиенты уже видят новые цены.` } : { ok: false, text: "Не получилось сохранить — проверьте значения." });
    if (r.ok) router.refresh();
  }

  const W = 600;
  const H = 360;
  const r = Math.min(160, t.radiusKm * 3.2);
  return (
    <section className="card" aria-label="Тариф и зона доставки" data-testid="tariff-block">
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "baseline", gap: "12px" }}>
        <h2>Тариф и зона доставки</h2>
        <span style={{ fontSize: "13px", color: "#5a4a3c" }}>Изменения сразу видны клиентам в карточке бани</span>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(380px, 100%), 1fr))", gap: "16px", alignItems: "start" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: "8px", padding: "16px", borderRadius: "12px", background: "#ffffff" }}>
            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
              <strong style={{ fontSize: "15px" }}>Цена за 1 км пути</strong>
              <span style={{ display: "flex", gap: "6px", alignItems: "center" }}>
                <button type="button" aria-label="Цена за км меньше" onClick={() => set({ pricePerKm: Math.max(0, t.pricePerKm - 10) })} style={stepBtn}>
                  −
                </button>
                <span style={valBox} data-testid="price-km">
                  {rubR(t.pricePerKm)}
                </span>
                <button type="button" aria-label="Цена за км больше" onClick={() => set({ pricePerKm: Math.min(1000, t.pricePerKm + 10) })} style={stepBtn}>
                  +
                </button>
              </span>
            </div>
            <span style={{ fontSize: "12px", color: "#5a4a3c", lineHeight: "17px" }}>Считаем путь туда и обратно: расстояние × 2 × цена. Шаг — 10 ₽.</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "8px", padding: "16px", borderRadius: "12px", background: "#ffffff" }}>
            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
              <strong style={{ fontSize: "15px" }}>Бесплатные километры для клиента</strong>
              <span style={{ display: "flex", gap: "6px", alignItems: "center" }}>
                <button type="button" aria-label="Бесплатных км меньше" onClick={() => set({ freeKm: Math.max(0, t.freeKm - 1) })} style={stepBtn}>
                  −
                </button>
                <span style={valBox} data-testid="free-km">
                  {t.freeKm} км
                </span>
                <button type="button" aria-label="Бесплатных км больше" onClick={() => set({ freeKm: Math.min(200, t.freeKm + 1) })} style={stepBtn}>
                  +
                </button>
              </span>
            </div>
            <span style={{ fontSize: "12px", color: "#5a4a3c", lineHeight: "17px" }}>
              Первые {t.freeKm} км от базы доставим бесплатно, дальше — по цене за 1 км. Например, адрес в 21 км: {t.freeKm} км бесплатно, оставшиеся {paid(21)} км × 2 × {t.pricePerKm} ₽ = {paid(21) ? rubR(paid(21) * 2 * t.pricePerKm) : "бесплатно"}. Поставьте 0 км, если бесплатной доставки нет.
            </span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "8px", padding: "16px", borderRadius: "12px", background: "#ffffff" }}>
            <strong style={{ fontSize: "15px" }}>Чан или купель вместе с баней, одним рейсом</strong>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }} role="radiogroup" aria-label="Скидка на доставку чана">
              {(
                [
                  [0, "полная цена"],
                  [25, "−25 %"],
                  [50, "−50 %"],
                  [100, "бесплатно"],
                ] as const
              ).map(([v, l]) => (
                <button key={v} type="button" role="radio" aria-checked={t.tubDiscount === v} onClick={() => set({ tubDiscount: v })} style={{ ...chip(t.tubDiscount === v), borderRadius: "999px" }}>
                  {l}
                </button>
              ))}
            </div>
            <span style={{ fontSize: "12px", color: "#5a4a3c", lineHeight: "17px" }}>Если клиент берёт у вас баню и ещё чан или купель, и вы везёте их одной машиной, — за доставку второго предмета он платит меньше. Это повышает шанс, что закажут оба.</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "8px", padding: "16px", borderRadius: "12px", background: "#fbf3e0", border: "1.5px solid #c9962f" }} data-testid="calc">
            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
              <strong style={{ fontSize: "15px" }}>Так посчитаем клиенту</strong>
              <span style={{ display: "flex", gap: "4px" }} role="radiogroup" aria-label="Расстояние для примера">
                {[5, 9, 21, 35].map((v) => (
                  <button key={v} type="button" role="radio" aria-checked={ex === v} onClick={() => setEx(v)} style={chip(ex === v)}>
                    {v} км
                  </button>
                ))}
              </span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "14px" }}>
              <span>
                Баня · {ex} км{paid(ex) ? ` − ${t.freeKm} км бесплатно = ${paid(ex)} км × 2 × ${t.pricePerKm} ₽` : ""}
              </span>
              <strong data-testid="calc-bath">{bathCost ? rubR(bathCost) : "бесплатно"}</strong>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "14px" }}>
              <span>+ чан тем же рейсом</span>
              <strong data-testid="calc-chan">{chanCost ? rubR(chanCost) : "бесплатно"}</strong>
            </div>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: "8px", padding: "16px", borderRadius: "12px", background: "#ffffff", border: "1px solid #e2e5ea" }}>
            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "8px" }}>
              <strong style={{ fontSize: "15px" }}>📍 Место стоянки бань</strong>
              <span style={{ fontSize: "12px", color: "#5a4a3c" }}>отсюда считаем километры</span>
            </div>
            <div style={{ position: "relative" }}>
              <input
                aria-label="Место стоянки"
                value={addr}
                placeholder="Город или посёлок стоянки"
                onChange={(e) => {
                  const v = e.target.value;
                  setAddr(v);
                  setBase(null);
                  if (timer.current) clearTimeout(timer.current);
                  timer.current = setTimeout(async () => {
                    if (v.trim().length < 2) return setItems([]);
                    const res = await fetch(`/api/cities?q=${encodeURIComponent(v)}`);
                    if (res.ok) setItems(((await res.json()) as { items: City[] }).items);
                  }, 200);
                }}
                style={{ width: "100%", boxSizing: "border-box", minHeight: "44px", padding: "0 12px", borderRadius: "10px", border: "1.5px solid #e2e5ea", font: "700 14px var(--font-manrope)", color: "#15263b" }}
              />
              {items.length > 0 && (
                <ul role="listbox" style={{ position: "absolute", top: "100%", left: 0, right: 0, zIndex: 10, margin: "4px 0 0", padding: 0, listStyle: "none", background: "#fff", borderRadius: "10px", boxShadow: "0 8px 24px rgba(21,38,59,.18)" }}>
                  {items.map((c) => (
                    <li key={`${c.name}-${c.region}`} role="option" aria-selected={false}>
                      <button
                        type="button"
                        onClick={() => {
                          const a = `${c.name}, ${c.region}`;
                          setAddr(a);
                          setBase({ address: a, lat: c.lat, lng: c.lng });
                          setItems([]);
                          setMsg(null);
                        }}
                        style={{ width: "100%", minHeight: "40px", padding: "0 12px", border: 0, background: "#fff", textAlign: "left", font: "600 14px var(--font-manrope)", color: "#15263b", cursor: "pointer" }}
                      >
                        {c.name} <span style={{ color: "#5a4a3c", fontSize: "12px" }}>{c.region}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "6px", fontSize: "13px" }}>
              <span>После аренды везём:</span>
              {(
                [
                  ["base", "на стоянку"],
                  ["home", "другой адрес (к дому)"],
                ] as const
              ).map(([v, l]) => (
                <button key={v} type="button" aria-pressed={t.returnTo === v} onClick={() => set({ returnTo: v })} style={{ ...chip(t.returnTo === v), borderRadius: "999px", minHeight: "32px" }}>
                  {l}
                </button>
              ))}
            </div>
            {t.returnTo === "home" && <input aria-label="Адрес возврата" value={t.returnAddress} onChange={(e) => set({ returnAddress: e.target.value })} placeholder="Куда везти баню после аренды" style={{ minHeight: "40px", padding: "0 12px", borderRadius: "10px", border: "1.5px solid #e2e5ea", font: "600 14px var(--font-manrope)" }} />}
            <span style={{ fontSize: "12px", color: "#5a4a3c", lineHeight: "17px" }}>Доставка к клиенту считается от места стоянки, возврат — до выбранного адреса. Если бани стоят в разных местах — стоянка задаётся в карточке каждой бани.</span>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
            <strong style={{ fontSize: "15px" }}>Где показывать мои бани</strong>
            <span style={{ display: "flex", flexWrap: "wrap", gap: "4px" }} role="radiogroup" aria-label="Радиус зоны">
              {[20, 30, 50].map((v) => (
                <button key={v} type="button" role="radio" aria-checked={t.radiusKm === v} onClick={() => set({ radiusKm: v })} style={chip(t.radiusKm === v)}>
                  {v} км
                </button>
              ))}
              <button type="button" role="radio" aria-checked={custom} onClick={() => set({ radiusKm: custom ? t.radiusKm : 40 })} style={chip(custom)}>
                ✎ Своя зона
              </button>
            </span>
          </div>
          {custom && (
            <label className="f">
              РАДИУС СВОЕЙ ЗОНЫ, КМ
              <input type="number" min={5} max={300} value={t.radiusKm} onChange={(e) => set({ radiusKm: Math.max(5, Math.min(300, Number(e.target.value) || 5)) })} />
            </label>
          )}
          <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto", borderRadius: "12px", border: "1px solid #e2e5ea", background: "#f2f2ee" }} role="img" aria-label={`Зона доставки: ${t.radiusKm} км от стоянки`}>
            <path d="M0 230 Q 300 190 600 210" stroke="#e8c96a" strokeWidth="6" fill="none" />
            <path d="M60 40 L 560 330" stroke="#ffffff" strokeWidth="8" fill="none" />
            <path d="M300 0 L 320 360" stroke="#ffffff" strokeWidth="6" fill="none" />
            <circle cx={W / 2} cy={H / 2} r={r} fill="rgba(62,106,74,.15)" stroke="#3e6a4a" strokeWidth="3" />
            <path d={`M${W / 2} ${H / 2} l -12 -26 a 13 13 0 1 1 24 0 z`} fill="#15263b" />
            <circle cx={W / 2} cy={H / 2 - 30} r="5" fill="#c9962f" />
            <rect x={W / 2 - 70} y={H / 2 + 8} width="140" height="24" rx="6" fill="#ffffff" stroke="#15263b" />
            <text x={W / 2} y={H / 2 + 25} textAnchor="middle" fontSize="13" fontWeight="800" fill="#15263b">
              Стоянка бань
            </text>
            <text x={W / 2 + r - 4} y={H / 2 - 6} textAnchor="end" fontSize="12" fontWeight="700" fill="#3e6a4a">
              {t.radiusKm} км
            </text>
          </svg>
          <span style={{ fontSize: "12px", color: "#5a4a3c" }}>Ваши бани видят только клиенты, чей адрес внутри зоны. Заказы снаружи не придут.</span>
        </div>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "12px" }}>
        <button type="button" className="pbtn dark" onClick={() => void save()}>
          Сохранить тариф и зону
        </button>
        {msg && (
          <span role={msg.ok ? "status" : "alert"} data-testid="tariff-message" style={{ fontWeight: 700, color: msg.ok ? "#2f5a3a" : "#8a2c2c" }}>
            {msg.text}
          </span>
        )}
      </div>
    </section>
  );
}
