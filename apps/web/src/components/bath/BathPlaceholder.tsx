/** Заглушка, пока у бани нет фото: светлый фон и силуэт бани-бочки, без технических надписей. */
export function BathPlaceholder({ style }: { style?: React.CSSProperties }) {
  return (
    <div aria-hidden="true" style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "linear-gradient(180deg, #f6f3ee 0%, #ece3d3 100%)", ...style }}>
      <svg viewBox="0 0 120 70" width="38%" style={{ maxWidth: "140px", opacity: 0.55 }}>
        <rect x="14" y="20" width="84" height="40" rx="20" fill="none" stroke="#9a5b34" strokeWidth="4" />
        <line x1="34" y1="22" x2="34" y2="58" stroke="#9a5b34" strokeWidth="3" />
        <line x1="78" y1="22" x2="78" y2="58" stroke="#9a5b34" strokeWidth="3" />
        <rect x="40" y="6" width="6" height="16" fill="#9a5b34" />
        <path d="M4 64 H116" stroke="#9a5b34" strokeWidth="3" strokeLinecap="round" />
      </svg>
    </div>
  );
}
