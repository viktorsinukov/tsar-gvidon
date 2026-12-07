import { useId } from "react";

/**
 * Временный знак «Царь Гвидон»: корона в медном круге и надпись (по прототипу главной).
 * Заменить на утверждённый логотип, когда он будет готов: достаточно поменять этот компонент.
 */
export function LogoMark({ size = 44 }: { size?: number }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`g${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#b8733a" />
          <stop offset="1" stopColor="#7a3f1d" />
        </linearGradient>
      </defs>
      <circle cx="24" cy="24" r="22.5" fill={`url(#g${id})`} stroke="#c9962f" strokeWidth="1.5" />
      <path d="M13.5 31.5h21l2-13-7 5.5-5.5-9-5.5 9-7-5.5z" fill="none" stroke="#f7f2e8" strokeWidth="2.2" strokeLinejoin="round" />
      <path d="M14 34.5h20" stroke="#f7f2e8" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ size = 44, tagline = true }: { size?: number; tagline?: boolean }) {
  return (
    <span className="inline-flex items-center gap-3">
      <LogoMark size={size} />
      <span className="flex flex-col leading-none">
        <span className="font-display text-xl text-paper sm:text-2xl">Царь Гвидон</span>
        {tagline && <span className="mt-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-gold-soft">сеть мобильных бань</span>}
      </span>
    </span>
  );
}
