"use client";

import { createContext, useContext, useState, type ReactNode } from "react";

/** Корпоратив: выбор нескольких бань и чанов галочками прямо в выдаче — затем одно оформление. */
const MAX = 10;
const Ctx = createContext<{ picked: string[]; toggle: (id: string) => void } | null>(null);

export function CorpPickProvider({ children }: { children: ReactNode }) {
  const [picked, setPicked] = useState<string[]>([]);
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= MAX ? p : [...p, id]));
  return <Ctx.Provider value={{ picked, toggle }}>{children}</Ctx.Provider>;
}

/** Галочка на карточке бани. */
export function CorpPickBox({ id, title }: { id: string; title: string }) {
  const c = useContext(Ctx);
  if (!c) return null;
  const on = c.picked.includes(id);
  const full = !on && c.picked.length >= MAX;
  return (
    <label style={{ position: "absolute", top: "10px", right: "10px", zIndex: 2, display: "inline-flex", alignItems: "center", gap: "8px", padding: "6px 10px", borderRadius: "10px", background: on ? "#c9962f" : "rgba(255,255,255,.95)", color: "#15263b", font: "800 13px var(--font-manrope)", boxShadow: "0 2px 8px rgba(21,38,59,.2)", cursor: full ? "not-allowed" : "pointer" }}>
      <input type="checkbox" checked={on} disabled={full} onChange={() => c.toggle(id)} aria-label={`Выбрать для корпоратива: ${title}`} style={{ width: "18px", height: "18px", accentColor: "#15263b" }} />
      {on ? "Выбрана" : "Выбрать"}
    </label>
  );
}

/** Нижняя панель: сколько выбрано, общая сумма и переход к одному оформлению. */
export function CorpPickBar({ items, qs }: { items: { id: string; title: string; total: number }[]; qs: string }) {
  const c = useContext(Ctx);
  if (!c) return null;
  const chosen = c.picked.map((id) => items.find((i) => i.id === id)).filter((x): x is { id: string; title: string; total: number } => Boolean(x));
  const sum = chosen.reduce((s, i) => s + i.total, 0);
  const n = chosen.length;
  const word = n % 10 === 1 && n % 100 !== 11 ? "баня" : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? "бани" : "бань";
  const href = n ? `/checkout?${new URLSearchParams({ bath: chosen[0]!.id, ...(n > 1 ? { also: chosen.slice(1).map((i) => i.id).join(",") } : {}), corp: "1" }).toString()}&${qs}` : "";
  return (
    <div data-testid="corp-bar" style={{ position: "sticky", bottom: 0, zIndex: 5, display: "flex", flexWrap: "wrap", alignItems: "center", gap: "12px", padding: "14px 24px", background: "#15263b", color: "#f3e9d8", boxShadow: "0 -6px 20px rgba(21,38,59,.25)" }}>
      <span style={{ display: "flex", flexDirection: "column", flex: "1 1 260px", minWidth: 0 }}>
        <strong data-testid="corp-count" style={{ fontSize: "16px" }}>
          {n ? `Выбрано: ${n} ${word} и чанов · ${(sum / 100).toLocaleString("ru-RU")} ₽` : "Отметьте галочками бани и чаны для вашего мероприятия"}
        </strong>
        <span style={{ fontSize: "12px", color: "#e8dcc6", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{n ? chosen.map((i) => i.title).join(" · ") : `до ${MAX} позиций разных владельцев — одна оплата, каждый владелец подтверждает свою баню`}</span>
      </span>
      {n > 0 ? (
        <a href={href} className="btn-gold" data-testid="corp-checkout-link" style={{ whiteSpace: "nowrap" }}>
          Оформить {n} {word} одним заказом
        </a>
      ) : (
        <span style={{ padding: "10px 18px", borderRadius: "999px", border: "1.5px solid rgba(201,150,47,.6)", color: "#c9b9a3", fontWeight: 700, fontSize: "14px" }}>Ничего не выбрано</span>
      )}
    </div>
  );
}
