"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { City } from "@gvidon/shared";
import { defaultPeriod, toParams, type SearchQuery } from "@/lib/search";

const lbl = { display: "flex", flexDirection: "column", padding: "4px 12px", font: "800 10px var(--font-manrope)", letterSpacing: ".12em", color: "#5a4a3c" } as const;
const inp = { border: 0, background: "transparent", font: "600 15px var(--font-manrope)", color: "#15263b", padding: 0, outline: "none", minWidth: 0, width: "100%" } as const;

/** Шапка выдачи по прототипу «2. Поиск»: название, строка «Куда / Когда / Найти», «Войти». Фильтры сохраняются. */
export function SearchTopBar({ q }: { q: SearchQuery }) {
  const router = useRouter();
  const period = defaultPeriod();
  const [addr, setAddr] = useState(q.addr);
  const [point, setPoint] = useState<{ lat: number; lng: number } | null>(q.lat !== null && q.lng !== null ? { lat: q.lat, lng: q.lng } : null);
  const [from, setFrom] = useState(q.from || period.from);
  const [to, setTo] = useState(q.to || period.to);
  const [items, setItems] = useState<City[]>([]);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  function onAddr(v: string) {
    setAddr(v);
    setPoint(null);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      if (v.trim().length < 2) return setItems([]);
      const r = await fetch(`/api/cities?q=${encodeURIComponent(v)}`);
      if (r.ok) setItems(((await r.json()) as { items: City[] }).items);
    }, 200);
  }

  return (
    <header style={{ background: "#15263b" }}>
      <div style={{ padding: "12px 24px", display: "flex", flexWrap: "wrap", alignItems: "center", gap: "20px" }}>
        <a href="/" style={{ fontFamily: "var(--font-monomakh), serif", fontSize: "24px", color: "#f3e9d8", textDecoration: "none" }}>
          Царь Гвидон
        </a>
        <form
          role="search"
          aria-label="Изменить поиск"
          style={{ flex: "1 1 520px", display: "flex", flexWrap: "wrap", gap: "6px", padding: "6px", borderRadius: "12px", background: "#ffffff", position: "relative" }}
          onSubmit={(e) => {
            e.preventDefault();
            setError(null);
            if (!q.self && !point) return setError("Выберите адрес из подсказок");
            if (to <= from) return setError("Забор должен быть позже доставки");
            router.push(`/search?${toParams({ ...q, addr, lat: point?.lat ?? null, lng: point?.lng ?? null, from, to })}`);
          }}
        >
          <label style={{ ...lbl, flex: "3 1 220px", minWidth: 0, position: "relative" }}>
            {q.self ? "ГОРОД" : "КУДА"}
            <input value={addr} onChange={(e) => onAddr(e.target.value)} placeholder="Город или посёлок" autoComplete="off" style={inp} aria-label="Куда привезти" role="combobox" aria-expanded={items.length > 0} aria-controls="st-suggest" />
            {items.length > 0 && (
              <ul id="st-suggest" role="listbox" style={{ position: "absolute", top: "100%", left: 0, right: 0, zIndex: 20, margin: "6px 0 0", padding: 0, listStyle: "none", background: "#fff", borderRadius: "12px", boxShadow: "0 12px 32px rgba(21,38,59,.2)", overflow: "hidden", letterSpacing: "normal" }}>
                {items.map((c) => (
                  <li key={`${c.name}-${c.region}`} role="option" aria-selected={false}>
                    <button
                      type="button"
                      onClick={() => {
                        setAddr(`${c.name}, ${c.region}`);
                        setPoint({ lat: c.lat, lng: c.lng });
                        setItems([]);
                      }}
                      style={{ width: "100%", minHeight: "44px", padding: "0 16px", border: 0, background: "#fff", textAlign: "left", font: "600 15px var(--font-manrope)", color: "#15263b", cursor: "pointer" }}
                    >
                      {c.name} <span style={{ color: "#5a4a3c", fontWeight: 500, fontSize: "13px" }}>{c.region}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </label>
          <div style={{ ...lbl, flex: "2 1 300px", minWidth: 0, borderLeft: "1px solid #e2e5ea" }}>
            КОГДА
            <span style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "6px", minWidth: 0 }}>
              <input type="datetime-local" value={from} onChange={(e) => setFrom(e.target.value)} style={{ ...inp, width: "auto", flex: "1 1 140px" }} aria-label="Привезти" required />
              <span style={{ font: "600 15px var(--font-manrope)", color: "#15263b" }}>→</span>
              <input type="datetime-local" value={to} onChange={(e) => setTo(e.target.value)} style={{ ...inp, width: "auto", flex: "1 1 140px" }} aria-label="Забрать" required />
            </span>
          </div>
          <button type="submit" style={{ minHeight: "44px", padding: "0 20px", border: 0, borderRadius: "10px", background: "#c9962f", color: "#15263b", font: "800 15px var(--font-manrope)", cursor: "pointer" }}>
            Найти
          </button>
          {error && (
            <p role="alert" style={{ flexBasis: "100%", margin: 0, padding: "6px 12px", color: "#b5462b", fontSize: "13px", fontWeight: 700 }}>
              {error}
            </p>
          )}
        </form>
        <a href="/account" style={{ color: "#f3e9d8", fontWeight: 700, textDecoration: "none" }}>
          Войти
        </a>
      </div>
    </header>
  );
}
