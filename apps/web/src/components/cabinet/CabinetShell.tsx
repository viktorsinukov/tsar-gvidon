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
        <span className="cnav-brand" style={{ padding: "0 14px 14px", fontSize: "14px", color: "#c9b9a3" }}>
          {who}
        </span>
        {/* На компьютере — столбец (обёртка «прозрачная»), на телефоне — одна строка разделов с прокруткой */}
        <div className="cnav-links">
          <CabNavLinks nav={nav} active={active} />
          {(bottom ?? []).map((b) => (
            <a key={b.href} href={b.href} className={`cnav-bottom${b.accent ? " add" : ""}`} style={b.accent ? undefined : { justifyContent: "center" }}>
              {b.label}
            </a>
          ))}
        </div>
        <span className="cnav-spacer" style={{ flex: 1 }} />
        {footer && <div className="cnav-footer">{footer}</div>}
      </nav>
      <main className="cmain">
        {banner}
        {children}
      </main>
    </div>
  );
}
