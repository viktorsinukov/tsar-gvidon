import { rub } from "@/lib/format";

export interface MapBath {
  id: string;
  title: string;
  base: { lat: number; lng: number } | null;
  baseCity: string | null;
  distanceKm: number | null;
  total: number;
  href: string;
}

const W = 600;
const H = 800;

/**
 * Схема по прототипу «2. Поиск: список и карта»: ваш адрес в центре, бани — по своим стоянкам,
 * зелёные линии — путь бани до вас с расстоянием, на метке — итог за ваши даты с доставкой.
 * Своя отрисовка без внешних карт: без ключей и сторонних запросов. Подложку карты подключим вместе с ключом карт.
 */
export function SearchMap({ center, label, baths }: { center: { lat: number; lng: number } | null; label: string; baths: MapBath[] }) {
  const pts = baths.filter((b) => b.base) as (MapBath & { base: { lat: number; lng: number } })[];
  const c = center ?? (pts[0] ? pts[0].base : { lat: 55.75, lng: 37.62 });
  const kx = Math.cos((c.lat * Math.PI) / 180);
  const dx = (p: { lat: number; lng: number }) => (p.lng - c.lng) * kx;
  const dy = (p: { lat: number; lng: number }) => p.lat - c.lat;
  const span = Math.max(0.05, ...pts.map((p) => Math.max(Math.abs(dx(p.base)) / (W / 2 - 70), Math.abs(dy(p.base)) / (H / 2 - 80))));
  const X = (p: { lat: number; lng: number }) => W / 2 + dx(p) / span;
  const Y = (p: { lat: number; lng: number }) => H / 2 - dy(p) / span;
  const cx = W / 2;
  const cy = H / 2;
  return (
    <div style={{ flex: "1 1 460px", minHeight: "600px", position: "relative", background: "#f2f2ee", borderLeft: "1px solid #e2e5ea", overflow: "hidden" }} role="img" aria-label={`Схема: ${pts.length} бань и их путь до адреса «${label}»`} data-testid="search-map">
      <svg width="100%" height="100%" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" style={{ position: "absolute", inset: 0, fontFamily: "var(--font-manrope), sans-serif" }} aria-hidden="true">
        <rect width={W} height={H} fill="#f2f2ee" />
        <g stroke="#e6e6e1" strokeWidth="1">
          {Array.from({ length: 13 }, (_, i) => (
            <path key={`v${i}`} d={`M${i * 50} 0V${H}`} />
          ))}
          {Array.from({ length: 17 }, (_, i) => (
            <path key={`h${i}`} d={`M0 ${i * 50}H${W}`} />
          ))}
        </g>
        <path d={`M0 ${H * 0.58} C 60 ${H * 0.54} 150 ${H * 0.59} 200 ${H * 0.7} S 160 ${H * 0.9} 60 ${H} L0 ${H}z`} fill="#d6ebc4" opacity=".7" />
        <path d={`M${W * 0.72} ${H * 0.15} C ${W * 0.87} ${H * 0.11} ${W} ${H * 0.18} ${W} ${H * 0.27} L${W} ${H * 0.37} C ${W * 0.9} ${H * 0.35} ${W * 0.78} ${H * 0.3} ${W * 0.72} ${H * 0.15}z`} fill="#d6ebc4" opacity=".7" />
        <g fill="none" strokeLinecap="round">
          {pts.map((p, i) => (
            <path key={p.id} d={`M${X(p.base)} ${Y(p.base)} L${cx} ${cy}`} stroke={i === 0 ? "#2fa83e" : "#5cc169"} strokeOpacity={i === 0 ? 1 : 0.75} strokeWidth={i === 0 ? 6 : 4} />
          ))}
        </g>
        <g fontSize="11" fontWeight="800">
          {pts.map((p, i) => {
            if (p.distanceKm === null) return null;
            const mx = (X(p.base) + cx) / 2;
            const my = (Y(p.base) + cy) / 2;
            const t = `${Math.round(p.distanceKm)} км`;
            return (
              <g key={`k${p.id}`}>
                <rect x={mx - 22} y={my - 10} width="44" height="20" rx="10" fill={i === 0 ? "#2fa83e" : "#ffffff"} stroke={i === 0 ? "none" : "#d6d6d0"} />
                <text x={mx} y={my + 4} textAnchor="middle" fill={i === 0 ? "#ffffff" : "#333333"}>
                  {t}
                </text>
              </g>
            );
          })}
        </g>
        <g fontSize="12" fontWeight="600" fill="#333333" stroke="#f2f2ee" strokeWidth="3" paintOrder="stroke">
          {pts.map((p) => (p.baseCity ? <text key={`c${p.id}`} x={X(p.base) + 18} y={Y(p.base) - 18}>{p.baseCity}</text> : null))}
        </g>
        {pts.map((p, i) => (
          <g key={`m${p.id}`}>
            <circle cx={X(p.base)} cy={Y(p.base)} r={i === 0 ? 15 : 13} fill={i === 0 ? "#15263b" : "#222222"} stroke={i === 0 ? "#c9962f" : "#ffffff"} strokeWidth={i === 0 ? 3 : 2} />
            <g fill="none" stroke="#ffffff" strokeWidth="1.6">
              <ellipse cx={X(p.base)} cy={Y(p.base)} rx="6.5" ry="4" />
              <path d={`M${X(p.base) - 3.5} ${Y(p.base) - 4}v8M${X(p.base) + 3.5} ${Y(p.base) - 4}v8`} />
            </g>
          </g>
        ))}
        {center && (
          <g>
            <path d={`M${cx} ${cy} c-12 -16 -18 -24 -18 -32 a18 18 0 1 1 36 0 c0 8 -6 16 -18 32z`} fill="#e53935" stroke="#ffffff" strokeWidth="2" />
            <circle cx={cx} cy={cy - 32} r="6" fill="#ffffff" />
            <text x={cx} y={cy + 22} textAnchor="middle" fontSize="13" fontWeight="800" fill="#15263b" stroke="#f2f2ee" strokeWidth="3" paintOrder="stroke">
              {label}
            </text>
          </g>
        )}
      </svg>
      {pts.map((p, i) => (
        <a
          key={`p${p.id}`}
          href={p.href}
          className={i === 0 ? "pin gold" : "pin"}
          style={{ left: `${(X(p.base) / W) * 100}%`, top: `${(Y(p.base) / H) * 100}%`, transform: "translate(-50%, calc(-100% - 18px))", textDecoration: "none" }}
          aria-label={`${p.title}: ${rub(p.total)}`}
        >
          {rub(p.total)}
        </a>
      ))}
      <div style={{ position: "absolute", left: "16px", bottom: "16px", padding: "10px 14px", borderRadius: "10px", background: "#ffffff", boxShadow: "0 2px 8px rgba(21,38,59,.15)", fontSize: "12px", lineHeight: "18px", color: "#15263b" }}>
        <div>
          <span style={{ display: "inline-block", width: "18px", height: "3px", background: "#5cc169", verticalAlign: "middle", marginRight: "6px" }} />
          путь бани до вас и расстояние
        </div>
        <div>
          <span style={{ display: "inline-block", width: "18px", height: "5px", background: "#2fa83e", verticalAlign: "middle", marginRight: "6px" }} />
          первая в выдаче
        </div>
        <div style={{ color: "#5a4a3c" }}>Цена на метке — итог за ваши даты с доставкой</div>
      </div>
    </div>
  );
}
