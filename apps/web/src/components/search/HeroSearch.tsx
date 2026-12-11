"use client";

import { HydrationGate } from "@/components/HydrationGate";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { City } from "@gvidon/shared";
import { defaultPeriod, toParams, type SearchQuery } from "@/lib/search";

/**
 * Поиск на первом экране по прототипу «1. Главная»: вкладки «С доставкой / Самовывоз»,
 * поля «Куда привезти», «Привезти», «Забрать» и золотая «Найти баню». Время — по Москве.
 */
export function HeroSearch({ initial, corp = false }: { initial?: Partial<SearchQuery>; corp?: boolean }) {
  const router = useRouter();
  const period = defaultPeriod();
  const [addr, setAddr] = useState(initial?.addr ?? "");
  const [point, setPoint] = useState<{ lat: number; lng: number } | null>(null);
  const [from, setFrom] = useState(initial?.from || period.from);
  const [to, setTo] = useState(initial?.to || period.to);
  const [self, setSelf] = useState(initial?.self ?? false);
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

  function pick(c: City) {
    setAddr(`${c.name}, ${c.region}`);
    setPoint({ lat: c.lat, lng: c.lng });
    setItems([]);
  }

  function locate() {
    setError(null);
    if (!navigator.geolocation) return setError("Браузер не даёт определить местоположение");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setPoint({ lat: p.coords.latitude, lng: p.coords.longitude });
        setAddr("Моё местоположение");
        setItems([]);
      },
      () => setError("Не удалось определить местоположение — выберите город из списка"),
      { timeout: 10_000 },
    );
  }

  function submit() {
    setError(null);
    if (!self && !point) return setError("Выберите адрес из подсказок или определите местоположение");
    if (to <= from) return setError("Забор должен быть позже доставки");
    router.push(`/search?${toParams({ addr, lat: point?.lat ?? null, lng: point?.lng ?? null, from, to, self, corp: corp || undefined })}`);
  }

  const tab = (on: boolean) =>
    on
      ? { minHeight: "44px", padding: "0 18px", borderRadius: "20px", border: 0, background: "#c9962f", color: "#15263b", font: "800 14px var(--font-manrope), sans-serif", cursor: "pointer" }
      : { minHeight: "44px", padding: "0 18px", borderRadius: "20px", border: "1.5px solid #15263b", background: "transparent", color: "#15263b", font: "700 14px var(--font-manrope), sans-serif", cursor: "pointer" };

  return (
    <form
      className="gv-search"
      role="search"
      aria-label="Поиск бани"
      style={{ maxWidth: "1240px", margin: "32px auto 0", padding: "0 24px 8px" }}
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <HydrationGate>
        <div style={{ display: "flex", gap: "8px", marginBottom: "12px" }} role="radiogroup" aria-label="Как получить баню">
          <button type="button" role="radio" aria-checked={!self} onClick={() => setSelf(false)} style={tab(!self)}>
            С доставкой
          </button>
          <button type="button" role="radio" aria-checked={self} onClick={() => setSelf(true)} style={tab(self)}>
            Самовывоз
          </button>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", padding: "10px", borderRadius: "18px", background: "#ffffff", border: "2px solid #c9962f", boxShadow: "0 20px 48px rgba(21,38,59,.24), 0 2px 6px rgba(21,38,59,.12)" }}>
          <div className="field" style={{ flex: "3 1 280px", position: "relative" }}>
            <label htmlFor="hs-addr">{self ? "Откуда заберёте (город)" : "Куда привезти"}</label>
            <div style={{ display: "flex", gap: "8px" }}>
              <input
                id="hs-addr"
                value={addr}
                onChange={(e) => onAddr(e.target.value)}
                placeholder="Город или посёлок"
                autoComplete="off"
                role="combobox"
                aria-expanded={items.length > 0}
                aria-controls="hs-suggest"
              />
              <button type="button" onClick={locate} aria-label="Определить моё местоположение" style={{ border: 0, background: "transparent", color: "#7b3f22", fontWeight: 800, cursor: "pointer", fontSize: "18px" }}>
                ⌖
              </button>
            </div>
            {items.length > 0 && (
              <ul id="hs-suggest" role="listbox" style={{ position: "absolute", top: "100%", left: 0, right: 0, zIndex: 10, margin: "6px 0 0", padding: 0, listStyle: "none", background: "#fff", borderRadius: "12px", boxShadow: "0 12px 32px rgba(21,38,59,.2)", overflow: "hidden" }}>
                {items.map((c) => (
                  <li key={`${c.name}-${c.region}`} role="option" aria-selected={false}>
                    <button type="button" onClick={() => pick(c)} style={{ width: "100%", minHeight: "44px", padding: "0 16px", border: 0, background: "#fff", textAlign: "left", font: "600 16px var(--font-manrope), sans-serif", color: "#15263b", cursor: "pointer" }}>
                      {c.name} <span style={{ color: "#5a4a3c", fontWeight: 500, fontSize: "14px" }}>{c.region}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="field" style={{ flex: "1 1 210px" }}>
            <label htmlFor="hs-from">{self ? "Заберу" : "Привезти"}</label>
            <input id="hs-from" type="datetime-local" value={from} onChange={(e) => setFrom(e.target.value)} required />
          </div>
          <div className="field" style={{ flex: "1 1 210px" }}>
            <label htmlFor="hs-to">{self ? "Верну" : "Забрать"}</label>
            <input id="hs-to" type="datetime-local" value={to} onChange={(e) => setTo(e.target.value)} required />
          </div>
          <button type="submit" className="btn-gold" style={{ flex: "0 1 200px", minHeight: "64px" }}>
            {corp ? "Подобрать бани и чаны" : "Найти баню"}
          </button>
        </div>
        {error && (
          <p role="alert" data-testid="search-error" style={{ margin: "10px 0 0", padding: "8px 12px", borderRadius: "12px", background: "#fbebeb", color: "#8a2c2c", fontSize: "14px", fontWeight: 600 }}>
            {error}
          </p>
        )}
      </HydrationGate>
    </form>
  );
}
