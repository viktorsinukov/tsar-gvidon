"use client";

import { usePathname } from "next/navigation";
import type { CabNavItem } from "./CabinetShell";

/** Пункты меню кабинета с подсветкой текущего раздела (самое длинное совпадение адреса). */
export function CabNavLinks({ nav, active }: { nav: CabNavItem[]; active?: string }) {
  const path = usePathname() ?? "";
  const cur =
    active ??
    nav
      .map((n) => n.href)
      .filter((h) => path === h || path.startsWith(`${h}/`))
      .sort((a, b) => b.length - a.length)[0];
  return (
    <>
      {nav.map((n) => (
        <a key={n.href} href={n.href} className={n.href === cur ? "on" : undefined} aria-current={n.href === cur ? "page" : undefined} data-testid={n.testId}>
          {n.label}
          {n.count ? ` · ${n.count}` : ""}
        </a>
      ))}
    </>
  );
}
