"use client";

import { HydrationGate } from "@/components/HydrationGate";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { City } from "@gvidon/shared";
import { defaultPeriod, toParams, type SearchQuery } from "@/lib/search";

/**
 * Форма поиска: адрес (подсказки по справочнику городов или геолокация), время доставки и забора, самовывоз.
 * Время — по Москве.
 */
export function SearchForm({ initial, compact = false }: { initial?: Partial<SearchQuery>; compact?: boolean }) {
  const router = useRouter();
  const period = defaultPeriod();
  const [addr, setAddr] = useState(initial?.addr ?? "");
  const [point, setPoint] = useState<{ lat: number; lng: number } | null>(
    initial?.lat !== null && initial?.lat !== undefined && initial?.lng !== null && initial?.lng !== undefined ? { lat: initial.lat, lng: initial.lng } : null,
  );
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
    router.push(`/search?${toParams({ ...initial, addr, lat: point?.lat ?? null, lng: point?.lng ?? null, from, to, self })}`);
  }

  return (
    <form
      role="search"
      className={`grid gap-3 rounded-2xl bg-white p-4 text-ink shadow-sm ${compact ? "md:grid-cols-[2fr_1fr_1fr_auto]" : "md:grid-cols-[2fr_1fr_1fr_auto]"}`}
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <HydrationGate>
        <div className="relative flex min-w-0 flex-col gap-1">
          <label htmlFor="sf-addr" className="text-sm font-medium">
            Куда привезти
          </label>
          <div className="flex gap-2">
            <input
              id="sf-addr"
              value={addr}
              onChange={(e) => onAddr(e.target.value)}
              placeholder="Город или посёлок"
              autoComplete="off"
              className="btn w-full min-w-0 rounded-xl border border-navy/20 px-3"
              role="combobox"
              aria-expanded={items.length > 0}
              aria-controls="sf-suggest"
            />
            <button type="button" onClick={locate} className="btn shrink-0 rounded-xl border border-navy/20 px-3 text-sm" aria-label="Определить моё местоположение">
              ⌖
            </button>
          </div>
          {items.length > 0 && (
            <ul id="sf-suggest" role="listbox" className="absolute top-full z-10 mt-1 w-full overflow-hidden rounded-xl border border-navy/10 bg-white shadow">
              {items.map((c) => (
                <li key={`${c.name}-${c.region}`} role="option" aria-selected={false}>
                  <button type="button" onClick={() => pick(c)} className="btn w-full px-3 text-left hover:bg-paper">
                    {c.name} <span className="text-sm text-ink/70">{c.region}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <label className="mt-1 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={self} onChange={(e) => setSelf(e.target.checked)} className="size-4" />
            Заберу сам (самовывоз)
          </label>
        </div>
        <label className="flex min-w-0 flex-col gap-1">
          <span className="text-sm font-medium">Доставка</span>
          <input type="datetime-local" value={from} onChange={(e) => setFrom(e.target.value)} className="btn w-full rounded-xl border border-navy/20 px-3" required />
        </label>
        <label className="flex min-w-0 flex-col gap-1">
          <span className="text-sm font-medium">Забор</span>
          <input type="datetime-local" value={to} onChange={(e) => setTo(e.target.value)} className="btn w-full rounded-xl border border-navy/20 px-3" required />
        </label>
        <button type="submit" className="btn self-start rounded-full bg-gold px-6 font-semibold text-navy md:mt-6">
          Найти баню
        </button>
        {error && (
          <p role="alert" data-testid="search-error" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800 md:col-span-4">
            {error}
          </p>
        )}
      </HydrationGate>
    </form>
  );
}
