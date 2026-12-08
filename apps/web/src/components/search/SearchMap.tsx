import { rub } from "@/lib/format";
import { OsmMap } from "@/components/map/OsmMap";

export interface MapBath {
  id: string;
  title: string;
  base: { lat: number; lng: number } | null;
  baseCity: string | null;
  distanceKm: number | null;
  total: number;
  href: string;
}

/**
 * Карта по прототипу «2. Поиск: список и карта» на подложке OpenStreetMap: ваш адрес, бани на своих стоянках,
 * зелёные линии — путь бани до вас с расстоянием, на метке — итог за ваши даты с доставкой.
 */
export function SearchMap({ center, label, baths }: { center: { lat: number; lng: number } | null; label: string; baths: MapBath[] }) {
  const pts = baths.filter((b) => b.base) as (MapBath & { base: { lat: number; lng: number } })[];
  return (
    <div style={{ flex: "1 1 460px", minHeight: "600px", position: "relative", borderLeft: "1px solid #e6e0d6" }}>
      <OsmMap
        height="fill"
        testId="search-map"
        ariaLabel={`Карта: ${pts.length} бань и их путь до адреса «${label}»`}
        markers={[
          ...pts.map((p, i) => ({ id: p.id, kind: "bath" as const, lat: p.base.lat, lng: p.base.lng, label: rub(p.total), caption: p.baseCity ?? undefined, href: p.href, primary: i === 0, ariaLabel: `${p.title}: ${rub(p.total)}` })),
          ...(center ? [{ id: "home", kind: "home" as const, lat: center.lat, lng: center.lng, caption: label, primary: true }] : []),
        ]}
        lines={center ? pts.map((p, i) => ({ id: p.id, from: p.base, to: center, label: p.distanceKm !== null ? `${Math.round(p.distanceKm)} км` : undefined, primary: i === 0 })) : []}
      >
      <div style={{ position: "absolute", left: "16px", bottom: "16px", padding: "10px 14px", borderRadius: "12px", background: "#ffffff", boxShadow: "0 2px 8px rgba(21,38,59,.15)", fontSize: "12px", lineHeight: "18px", color: "#15263b" }}>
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
      </OsmMap>
    </div>
  );
}
