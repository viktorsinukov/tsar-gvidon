/** Знак и надпись «Царь Гвидон» по прототипу: корона в медальоне, золотая рамка. */
export function BrandLogo({ size = 44, wordSize = 26, color = "#f3e9d8", tagline = true }: { size?: number; wordSize?: number; color?: string; tagline?: boolean }) {
  return (
    <span style={{ display: "flex", alignItems: "center", gap: "12px", color }}>
      <span style={{ width: size, height: size, borderRadius: "50%", border: "2px solid #c9962f", background: "#9a5b34", display: "flex", alignItems: "center", justifyContent: "center", flex: "none" }} aria-hidden="true">
        <svg width={Math.round(size * 0.55)} height={Math.round(size * 0.55)} viewBox="0 0 24 24" fill="none" stroke="#f3e9d8" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 10l3 3 5-7 5 7 3-3-2 9H6z" />
        </svg>
      </span>
      <span style={{ display: "flex", flexDirection: "column" }}>
        <span style={{ fontFamily: "var(--font-monomakh), serif", fontSize: wordSize, lineHeight: `${wordSize}px` }}>Царь Гвидон</span>
        {tagline && <span style={{ fontSize: "11px", fontWeight: 800, letterSpacing: ".14em", color: "#c9962f" }}>СЕТЬ МОБИЛЬНЫХ БАНЬ</span>}
      </span>
    </span>
  );
}
