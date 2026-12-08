import { CHIP_STYLE, type CardChip } from "@/lib/cardInfo";

/** Плашки поверх фото в карточке бани: до двух, слева сверху. */
export function CardChips({ chips }: { chips: CardChip[] }) {
  if (chips.length === 0) return null;
  return (
    <span style={{ position: "absolute", top: "12px", left: "12px", display: "flex", gap: "6px", flexWrap: "wrap" }}>
      {chips.map((c) => (
        <span key={c.text} data-testid="card-chip" style={{ padding: "4px 10px", borderRadius: "999px", font: "700 12px/16px var(--font-manrope), sans-serif", boxShadow: "0 1px 3px rgba(12,22,36,.25)", ...CHIP_STYLE[c.tone] }}>
          {c.text}
        </span>
      ))}
    </span>
  );
}
