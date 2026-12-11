"use client";

import { HydrationGate } from "@/components/HydrationGate";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { City } from "@gvidon/shared";
import { defaultPeriod, toParams, type SearchQuery } from "@/lib/search";

const box = { display: "flex", flexDirection: "column", gap: "2px", padding: "8px 12px", borderRadius: "12px", background: "#ffffff", font: "800 11px var(--font-manrope)", letterSpacing: ".12em", color: "#5a4a3c", position: "relative", minWidth: 0 } as const;
const inp = { border: 0, background: "transparent", font: "600 14px var(--font-manrope)", color: "#15263b", padding: 0, outline: "none", width: "100%", minWidth: 0, letterSpacing: "normal" } as const;

/** Даты и адрес на карточке бани, если пришли не из поиска: «Посчитать» — итог с доставкой. */
export function DatesForm({ bathId, q }: { bathId: string; q: SearchQuery }) {
  const router = useRouter();
  const period = defaultPeriod();
  const [addr, setAddr] = useState(q.addr);
  const [point, setPoint] = useState<{ lat: number; lng: number } | null>(q.lat !== null && q.lng !== null ? { lat: q.lat, lng: q.lng } : null);
  const [from, setFrom] = useState(q.from || period.from);
  const [to, setTo] = useState(q.to || period.to);
  const [self, setSelf] = useState(q.self);
  const [items, setItems] = useState<City[]>([]);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  return (
    <form
      style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: "6px", minWidth: 0 }}
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        if (!self && !point) return setError("Выберите адрес из подсказок или самовывоз");
        if (to <= from) return setError("Забор должен быть позже доставки");
        router.push(`/baths/${bathId}?${toParams({ ...q, addr, lat: point?.lat ?? null, lng: point?.lng ?? null, from, to, self })}`);
      }}
    >
      <HydrationGate>
        {/* Дата со временем целиком не помещается в половину узкой карточки — каждое поле на всю ширину */}
        <label style={{ ...box, gridColumn: "span 2" }}>
          ПРИВЕЗТИ
          <input type="datetime-local" value={from} onChange={(e) => setFrom(e.target.value)} style={inp} required />
        </label>
        <label style={{ ...box, gridColumn: "span 2" }}>
          ЗАБРАТЬ
          <input type="datetime-local" value={to} onChange={(e) => setTo(e.target.value)} style={inp} required />
        </label>
        <label style={{ ...box, gridColumn: "span 2" }}>
          АДРЕС
          <input
            value={addr}
            disabled={self}
            onChange={(e) => {
              const v = e.target.value;
              setAddr(v);
              setPoint(null);
              if (timer.current) clearTimeout(timer.current);
              timer.current = setTimeout(async () => {
                if (v.trim().length < 2) return setItems([]);
                const r = await fetch(`/api/cities?q=${encodeURIComponent(v)}`);
                if (r.ok) setItems(((await r.json()) as { items: City[] }).items);
              }, 200);
            }}
            placeholder="Город или посёлок"
            autoComplete="off"
            style={inp}
          />
          {items.length > 0 && (
            <ul role="listbox" style={{ position: "absolute", top: "100%", left: 0, right: 0, zIndex: 10, margin: "4px 0 0", padding: 0, listStyle: "none", background: "#fff", borderRadius: "12px", boxShadow: "0 12px 32px rgba(21,38,59,.2)", overflow: "hidden", letterSpacing: "normal" }}>
              {items.map((c) => (
                <li key={`${c.name}-${c.region}`} role="option" aria-selected={false}>
                  <button
                    type="button"
                    onClick={() => {
                      setAddr(`${c.name}, ${c.region}`);
                      setPoint({ lat: c.lat, lng: c.lng });
                      setItems([]);
                    }}
                    style={{ width: "100%", minHeight: "44px", padding: "0 12px", border: 0, background: "#fff", textAlign: "left", font: "600 14px var(--font-manrope)", color: "#15263b", cursor: "pointer" }}
                  >
                    {c.name} <span style={{ color: "#5a4a3c", fontWeight: 500, fontSize: "12px" }}>{c.region}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </label>
        <label style={{ gridColumn: "span 2", display: "flex", alignItems: "center", gap: "8px", fontSize: "14px", fontWeight: 600 }}>
          <input type="checkbox" checked={self} onChange={(e) => setSelf(e.target.checked)} style={{ accentColor: "#15263b" }} /> Заберу сам (самовывоз)
        </label>
        {error && (
          <p role="alert" style={{ gridColumn: "span 2", margin: 0, color: "#8a2c2c", fontSize: "14px", fontWeight: 700 }}>
            {error}
          </p>
        )}
        <button type="submit" style={{ gridColumn: "span 2", minHeight: "48px", borderRadius: "12px", border: 0, background: "#c9962f", color: "#15263b", font: "800 16px var(--font-manrope)", cursor: "pointer" }}>
          Посчитать с доставкой
        </button>
      </HydrationGate>
    </form>
  );
}
