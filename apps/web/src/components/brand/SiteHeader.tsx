import { BrandLogo } from "./BrandLogo";

export const SITE_MENU = [
  { href: "/search", label: "Найти баню" },
  { href: "/sertifikaty", label: "Сертификаты" },
  { href: "/#corp", label: "Корпоративы" },
  { href: "/#owners", label: "Владельцам бань" },
] as const;

const pill = { display: "inline-flex", alignItems: "center", minHeight: "44px", padding: "0 18px", border: "1.5px solid rgba(201,150,47,.9)", borderRadius: "999px", background: "rgba(12,22,36,.38)", backdropFilter: "blur(6px)", color: "#f3e9d8", textDecoration: "none" } as const;

/**
 * Шапка сайта по прототипу «1. Главная»: знак, меню-«пилюли» с золотой рамкой, золотая «Войти».
 * overlay — поверх иллюстрации на первом экране; иначе — на тёмно-синей подложке.
 */
export function SiteHeader({ overlay = false }: { overlay?: boolean }) {
  return (
    <header style={overlay ? { position: "absolute", top: 0, left: 0, right: 0, zIndex: 3, color: "#f3e9d8" } : { background: "#15263b", color: "#f3e9d8" }}>
      <div style={{ maxWidth: "1240px", margin: "0 auto", padding: "14px 24px", display: "flex", flexWrap: "wrap", alignItems: "center", gap: "24px" }}>
        <a href="/" aria-label="Царь Гвидон — на главную" style={{ textDecoration: "none" }}>
          <BrandLogo />
        </a>
        <nav style={{ display: "flex", flexWrap: "wrap", gap: "10px", flex: "1 1 auto", justifyContent: "center", fontSize: "15px", fontWeight: 600 }} aria-label="Основное меню">
          {SITE_MENU.map((m) => (
            <a key={m.href} href={m.href} style={pill}>
              {m.label}
            </a>
          ))}
        </nav>
        <a href="/account" style={{ display: "inline-flex", alignItems: "center", gap: "8px", minHeight: "44px", padding: "0 22px", border: "1.5px solid #c9962f", borderRadius: "999px", background: "#c9962f", color: "#15263b", textDecoration: "none", fontWeight: 800, fontSize: "15px" }}>
          Войти
        </a>
      </div>
    </header>
  );
}
