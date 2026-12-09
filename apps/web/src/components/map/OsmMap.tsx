"use client";

import { useEffect, useMemo, useRef, useState } from "react";

/**
 * Карта на бесплатной подложке OpenStreetMap — без ключей и внешних скриптов: плитки-картинки и SVG поверх.
 * Тестовая замена Яндекс Карт: метки, линии «баня → клиент» с расстоянием, круги радиуса, маршрут дня.
 * Перетаскивается мышью и пальцем, масштаб — кнопками «+» и «−».
 */

export interface MapPoint {
  lat: number;
  lng: number;
}
export interface MapMarker extends MapPoint {
  id: string;
  /** Что за точка: баня (стоянка), адрес клиента, доставка, забор, база водителя/мастера. */
  kind: "bath" | "home" | "delivery" | "pickup" | "base";
  /** Подпись-плашка над меткой (например, цена). */
  label?: string;
  /** Мелкая подпись рядом (город, время). */
  caption?: string;
  href?: string;
  primary?: boolean;
  ariaLabel?: string;
}
export interface MapLine {
  id: string;
  from: MapPoint;
  to: MapPoint;
  label?: string;
  primary?: boolean;
}
export interface MapCircle extends MapPoint {
  id: string;
  radiusKm: number;
  color?: string;
}

const TILE = 256;
const MAX_ZOOM = 16;
const MIN_ZOOM = 3;

function project(p: MapPoint, z: number) {
  const s = TILE * 2 ** z;
  const lat = Math.max(-85, Math.min(85, p.lat));
  const sin = Math.sin((lat * Math.PI) / 180);
  return { x: ((p.lng + 180) / 360) * s, y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * s };
}

/** Точки на краях круга, чтобы радиус целиком помещался при подборе масштаба. */
function circleBox(c: MapCircle): MapPoint[] {
  const dLat = c.radiusKm / 111;
  const dLng = c.radiusKm / (111 * Math.cos((c.lat * Math.PI) / 180));
  return [
    { lat: c.lat + dLat, lng: c.lng },
    { lat: c.lat - dLat, lng: c.lng },
    { lat: c.lat, lng: c.lng + dLng },
    { lat: c.lat, lng: c.lng - dLng },
  ];
}

/** Метров в пикселе на широте lat при масштабе z. */
function metersPerPx(lat: number, z: number) {
  return (40075016.686 * Math.cos((lat * Math.PI) / 180)) / (TILE * 2 ** z);
}

const ZBTN: React.CSSProperties = { width: "34px", height: "34px", borderRadius: "8px", border: "1px solid #e6e0d6", background: "#ffffff", font: "700 18px var(--font-manrope)", color: "#15263b", cursor: "pointer" };

const PIN: Record<MapMarker["kind"], { fill: string; ring: string }> = {
  bath: { fill: "#222222", ring: "#ffffff" },
  home: { fill: "#e53935", ring: "#ffffff" },
  delivery: { fill: "#15263b", ring: "#ffffff" },
  pickup: { fill: "#b7791f", ring: "#ffffff" },
  base: { fill: "#2f5d50", ring: "#ffffff" },
};

const plural = (n: number) => (n % 10 === 1 && n % 100 !== 11 ? "баня" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? "бани" : "бань");

export function OsmMap({
  markers = [],
  lines = [],
  circles = [],
  route,
  height = 360,
  ariaLabel,
  testId,
  fallbackCenter = { lat: 55.75, lng: 37.62 },
  children,
}: {
  markers?: MapMarker[];
  lines?: MapLine[];
  circles?: MapCircle[];
  route?: MapPoint[];
  height?: number | string;
  ariaLabel: string;
  testId?: string;
  fallbackCenter?: MapPoint;
  children?: React.ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [view, setView] = useState<{ z: number; cx: number; cy: number } | null>(null);
  const drag = useRef<{ x: number; y: number; cx: number; cy: number; moved: boolean } | null>(null);

  const all = useMemo(() => [...markers, ...lines.flatMap((l) => [l.from, l.to]), ...circles.flatMap(circleBox), ...(route ?? [])], [markers, lines, circles, route]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  // Подбор масштаба и центра так, чтобы все точки поместились с отступом
  useEffect(() => {
    if (!size || size.w === 0) return;
    const pts = all.length ? all : [fallbackCenter];
    let z = MAX_ZOOM;
    for (; z > MIN_ZOOM; z--) {
      const ps = pts.map((p) => project(p, z));
      const w = Math.max(...ps.map((p) => p.x)) - Math.min(...ps.map((p) => p.x));
      const h = Math.max(...ps.map((p) => p.y)) - Math.min(...ps.map((p) => p.y));
      if (w <= size.w - 120 && h <= size.h - 120) break;
    }
    // Не приближаем сильнее уровня улиц района: точки рядом друг с другом не должны «упираться» в дома
    z = Math.min(z, pts.length === 1 ? 12 : 14);
    const ps = pts.map((p) => project(p, z));
    setView({ z, cx: (Math.max(...ps.map((p) => p.x)) + Math.min(...ps.map((p) => p.x))) / 2, cy: (Math.max(...ps.map((p) => p.y)) + Math.min(...ps.map((p) => p.y))) / 2 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size?.w, size?.h, JSON.stringify(all)]);

  const zoom = (d: number) =>
    setView((v) => {
      if (!v) return v;
      const z = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, v.z + d));
      const k = 2 ** (z - v.z);
      return { z, cx: v.cx * k, cy: v.cy * k };
    });

  /** Приблизить к точке (клик по группе меток). */
  const zoomTo = (p: MapPoint, d = 2) =>
    setView((v) => {
      if (!v) return v;
      const z = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, v.z + d));
      const q = project(p, z);
      return { z, cx: q.x, cy: q.y };
    });

  const W = size?.w ?? 0;
  const H = size?.h ?? 0;
  const left = view ? view.cx - W / 2 : 0;
  const top = view ? view.cy - H / 2 : 0;
  const at = (p: MapPoint) => {
    const q = project(p, view?.z ?? 0);
    return { x: q.x - left, y: q.y - top };
  };

  // Метки с подписью (цены в поиске), стоящие ближе ~48 px, собираются в группу «3 бани · от 9 000 ₽»:
  // плашки не перекрывают друг друга, по каждой удобно попасть пальцем; клик по группе приближает карту
  const clustered = new Set<string>();
  const clusters: { key: string; x: number; y: number; count: number; from: string | null; point: MapPoint }[] = [];
  if (view) {
    const labeled = markers.filter((m) => m.label && !m.primary).map((m) => ({ m, p: at(m) }));
    const groups: { m: MapMarker; p: { x: number; y: number } }[][] = [];
    for (const item of labeled) {
      const g = groups.find((gr) => Math.abs(gr[0]!.p.x - item.p.x) < 48 && Math.abs(gr[0]!.p.y - item.p.y) < 30);
      if (g) g.push(item);
      else groups.push([item]);
    }
    for (const g of groups) {
      if (g.length < 2) continue;
      g.forEach((x) => clustered.add(x.m.id));
      const prices = g.map((x) => ({ text: x.m.label ?? "", n: Number((x.m.label ?? "").replace(/\D/g, "")) || Infinity }));
      const min = prices.reduce((a, b) => (b.n < a.n ? b : a));
      const cx = g.reduce((s2, x) => s2 + x.p.x, 0) / g.length;
      const cy = g.reduce((s2, x) => s2 + x.p.y, 0) / g.length;
      const lat = g.reduce((s2, x) => s2 + x.m.lat, 0) / g.length;
      const lng = g.reduce((s2, x) => s2 + x.m.lng, 0) / g.length;
      clusters.push({ key: g.map((x) => x.m.id).join(","), x: cx, y: cy, count: g.length, from: min.n !== Infinity ? min.text : null, point: { lat, lng } });
    }
  }

  const tiles: { key: string; src: string; x: number; y: number }[] = [];
  if (view && W) {
    const n = 2 ** view.z;
    for (let tx = Math.floor(left / TILE); tx <= Math.floor((left + W) / TILE); tx++) {
      for (let ty = Math.floor(top / TILE); ty <= Math.floor((top + H) / TILE); ty++) {
        if (ty < 0 || ty >= n) continue;
        const wx = ((tx % n) + n) % n;
        tiles.push({ key: `${view.z}/${tx}/${ty}`, src: `https://tile.openstreetmap.org/${view.z}/${wx}/${ty}.png`, x: tx * TILE - left, y: ty * TILE - top });
      }
    }
  }

  return (
    <div
      ref={box}
      role="region"
      aria-label={ariaLabel}
      data-testid={testId}
      style={{ ...(height === "fill" ? { position: "absolute", inset: 0 } : { position: "relative", height }), overflow: "hidden", background: "#e5f4e4", borderRadius: "inherit", touchAction: "none", cursor: drag.current ? "grabbing" : "grab", userSelect: "none" }}
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest("a,button") || !view) return;
        drag.current = { x: e.clientX, y: e.clientY, cx: view.cx, cy: view.cy, moved: false };
        (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        const dx = e.clientX - d.x;
        const dy = e.clientY - d.y;
        if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
        setView((v) => (v ? { ...v, cx: d.cx - dx, cy: d.cy - dy } : v));
      }}
      onPointerUp={() => {
        drag.current = null;
      }}
      onWheel={(e) => {
        if (e.ctrlKey) zoom(e.deltaY < 0 ? 1 : -1);
      }}
    >
      {tiles.map((t) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={t.key} src={t.src} alt="" width={TILE} height={TILE} draggable={false} loading="lazy" referrerPolicy="strict-origin-when-cross-origin" style={{ position: "absolute", left: t.x, top: t.y, width: TILE, height: TILE, maxWidth: "none" }} />
      ))}
      {view && (
        <svg width={W} height={H} style={{ position: "absolute", inset: 0, pointerEvents: "none" }} aria-hidden="true">
          {circles.map((c) => {
            const p = at(c);
            const r = (c.radiusKm * 1000) / metersPerPx(c.lat, view.z);
            return <circle key={c.id} cx={p.x} cy={p.y} r={r} fill={c.color ?? "#2f5d50"} fillOpacity=".12" stroke={c.color ?? "#2f5d50"} strokeWidth="2" strokeDasharray="6 5" />;
          })}
          {route && route.length > 1 && <polyline points={route.map((p) => `${at(p).x},${at(p).y}`).join(" ")} fill="none" stroke="#15263b" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" strokeOpacity=".8" />}
          {lines.map((l) => {
            const a = at(l.from);
            const b = at(l.to);
            return <line key={l.id} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={l.primary ? "#2fa83e" : "#5cc169"} strokeWidth={l.primary ? 6 : 4} strokeOpacity={l.primary ? 1 : 0.8} strokeLinecap="round" />;
          })}
        </svg>
      )}
      {view &&
        lines.map((l) => {
          if (!l.label) return null;
          const a = at(l.from);
          const b = at(l.to);
          return (
            <span key={`ll${l.id}`} style={{ position: "absolute", left: (a.x + b.x) / 2, top: (a.y + b.y) / 2, transform: "translate(-50%,-50%)", padding: "2px 8px", borderRadius: "12px", background: l.primary ? "#23803a" : "#ffffff", color: l.primary ? "#ffffff" : "#333333", border: l.primary ? "none" : "1px solid #e6e0d6", font: "800 11px var(--font-manrope)", pointerEvents: "none", whiteSpace: "nowrap" }}>
              {l.label}
            </span>
          );
        })}
      {view &&
        markers.map((m) => {
          const p = at(m);
          const s = PIN[m.kind];
          const Tag = m.href ? "a" : "span";
          const showLabel = m.label && !clustered.has(m.id);
          return (
            <span key={m.id} style={{ position: "absolute", left: p.x, top: p.y, width: 0, height: 0 }}>
              <span aria-hidden="true" style={{ position: "absolute", left: m.primary ? -9 : -7, top: m.primary ? -9 : -7, width: m.primary ? 18 : 14, height: m.primary ? 18 : 14, borderRadius: "50%", background: s.fill, border: `${m.primary ? 3 : 2}px solid ${m.primary ? "#c9962f" : s.ring}`, boxShadow: "0 1px 4px rgba(0,0,0,.35)" }} />
              {m.caption && (
                <span style={{ position: "absolute", left: 12, top: -8, font: "700 12px var(--font-manrope)", color: "#222222", whiteSpace: "nowrap", textShadow: "0 0 3px #fff, 0 0 3px #fff, 0 0 3px #fff" }}>{m.caption}</span>
              )}
              {showLabel && (
                <Tag
                  {...(m.href ? { href: m.href } : {})}
                  className={m.primary ? "pin gold" : "pin"}
                  aria-label={m.ariaLabel}
                  onClick={(e: React.MouseEvent) => {
                    if (drag.current?.moved) e.preventDefault();
                  }}
                  style={{ position: "absolute", left: 0, top: 0, transform: "translate(-50%, calc(-100% - 12px))", textDecoration: "none", whiteSpace: "nowrap" }}
                >
                  {m.label}
                </Tag>
              )}
            </span>
          );
        })}
      {view &&
        clusters.map((c) => (
          <button
            key={c.key}
            type="button"
            className="pin cluster"
            data-testid="map-cluster"
            aria-label={`${c.count} ${plural(c.count)} рядом — приблизить`}
            onClick={() => {
              if (!drag.current?.moved) zoomTo(c.point);
            }}
            style={{ position: "absolute", left: c.x, top: c.y, transform: "translate(-50%, calc(-100% - 12px))", whiteSpace: "nowrap", cursor: "pointer" }}
          >
            {c.count} {plural(c.count)}
            {c.from ? ` · от ${c.from}` : ""}
          </button>
        ))}
      <div style={{ position: "absolute", right: "10px", top: "10px", display: "flex", flexDirection: "column", gap: "4px" }}>
        <button type="button" aria-label="Приблизить карту" onClick={() => zoom(1)} style={ZBTN}>
          +
        </button>
        <button type="button" aria-label="Отдалить карту" onClick={() => zoom(-1)} style={ZBTN}>
          −
        </button>
      </div>
      {children}
      <span style={{ position: "absolute", right: 0, bottom: 0, padding: "2px 6px", background: "rgba(255,255,255,.85)", fontSize: "11px", color: "#333333" }}>
        ©{" "}
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer" style={{ color: "#333333" }}>
          участники OpenStreetMap
        </a>
      </span>
    </div>
  );
}
