import type { ReactNode } from "react";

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
export function CabinetShell({ title = "Царь Гвидон", who, nav, active, bottom, children, label }: { title?: string; who: string; nav: CabNavItem[]; active: string; bottom?: { href: string; label: string; accent?: boolean }[]; children: ReactNode; label: string }) {
  return (
    <div className="cab">
      <nav className="cnav" aria-label={label}>
        <a href="/" className="cnav-brand" style={{ fontFamily: "var(--font-monomakh), serif", fontSize: "24px", color: "#f3e9d8", padding: "0 14px 4px", minHeight: 0 }}>
          {title}
        </a>
        <span className="cnav-brand" style={{ padding: "0 14px 14px", fontSize: "13px", color: "#c9b9a3" }}>
          {who}
        </span>
        {nav.map((n) => (
          <a key={n.href} href={n.href} className={n.href === active ? "on" : undefined} aria-current={n.href === active ? "page" : undefined} data-testid={n.testId}>
            {n.label}
            {n.count ? ` · ${n.count}` : ""}
          </a>
        ))}
        <span className="cnav-spacer" style={{ flex: 1 }} />
        {(bottom ?? []).map((b) => (
          <a key={b.href} href={b.href} className={b.accent ? "add" : undefined} style={b.accent ? undefined : { justifyContent: "center" }}>
            {b.label}
          </a>
        ))}
      </nav>
      <main className="cmain">{children}</main>
    </div>
  );
}
