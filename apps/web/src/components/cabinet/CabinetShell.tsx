import type { ReactNode } from "react";
import { CabNavLinks } from "./CabNavLinks";

export interface CabNavItem {
  href: string;
  label: string;
  count?: number | null;
  testId?: string;
}

/**
 * Каркас кабинета по прототипам: тёмно-синяя колонка слева (название, кто вошёл, разделы, кнопки внизу)
 * и рабочая область справа. На телефоне колонка становится строкой разделов сверху.
 */
export function CabinetShell({ title = "Царь Гвидон", who, nav, active, bottom, children, label, banner, footer }: { title?: string; who: string; nav: CabNavItem[]; active?: string; bottom?: { href: string; label: string; accent?: boolean }[]; children: ReactNode; label: string; banner?: ReactNode; footer?: ReactNode }) {
  return (
    <div className="cab">
      <nav className="cnav" aria-label={label}>
        <a href="/" className="cnav-brand" style={{ fontFamily: "var(--font-monomakh), serif", fontSize: "24px", color: "#f3e9d8", padding: "0 14px 4px", minHeight: 0 }}>
          {title}
        </a>
        <span className="cnav-brand" style={{ padding: "0 14px 14px", fontSize: "13px", color: "#c9b9a3" }}>
          {who}
        </span>
        <CabNavLinks nav={nav} active={active} />
        <span className="cnav-spacer" style={{ flex: 1 }} />
        {footer}
        {(bottom ?? []).map((b) => (
          <a key={b.href} href={b.href} className={b.accent ? "add" : undefined} style={b.accent ? undefined : { justifyContent: "center" }}>
            {b.label}
          </a>
        ))}
      </nav>
      <main className="cmain">
        {banner}
        {children}
      </main>
    </div>
  );
}
