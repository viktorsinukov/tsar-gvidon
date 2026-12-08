import { currentSession } from "@/server/session";
import { BrandLogo } from "./BrandLogo";
import { CartButton } from "./CartButton";

/** Меню шапки: каждая «пилюля» ведёт на свою внутреннюю страницу, а не прокручивает главную. */
export const SITE_MENU = [
  { href: "/search", label: "Найти баню" },
  { href: "/sertifikaty", label: "Сертификаты" },
  { href: "/korporativy", label: "Корпоративы" },
  { href: "/become-owner", label: "Владельцам бань" },
] as const;

const pill = { display: "inline-flex", alignItems: "center", minHeight: "44px", padding: "0 18px", border: "1.5px solid rgba(201,150,47,.9)", borderRadius: "999px", background: "rgba(12,22,36,.38)", backdropFilter: "blur(6px)", color: "#f3e9d8", textDecoration: "none" } as const;
const round = { display: "inline-flex", alignItems: "center", justifyContent: "center", position: "relative", width: "44px", height: "44px", borderRadius: "999px", border: "1.5px solid #c9962f", textDecoration: "none" } as const;

/**
 * Единая шапка сайта по прототипу «1. Главная» — одинаковая во всех публичных разделах:
 * знак, меню-«пилюли» с золотой рамкой, справа — «Войти» или, после входа, корзина и кабинет.
 * overlay — поверх иллюстрации на первом экране главной; иначе — на тёмно-синей подложке.
 */
export async function SiteHeader({ overlay = false }: { overlay?: boolean }) {
  const session = await currentSession();
  return (
    <header data-testid="site-header" className="site-header" style={overlay ? { position: "absolute", top: 0, left: 0, right: 0, zIndex: 3, color: "#f3e9d8" } : { background: "#15263b", color: "#f3e9d8" }}>
      <div className="site-header-row" style={{ maxWidth: "1240px", margin: "0 auto", padding: "14px 24px", display: "flex", flexWrap: "wrap", alignItems: "center", gap: "24px" }}>
        <a href="/" aria-label="Царь Гвидон — на главную" className="site-logo" style={{ textDecoration: "none" }}>
          <BrandLogo />
        </a>
        <nav className="site-nav" style={{ display: "flex", flexWrap: "wrap", gap: "10px", flex: "1 1 auto", justifyContent: "center", fontSize: "16px", fontWeight: 600 }} aria-label="Основное меню">
          {SITE_MENU.map((m) => (
            <a key={m.href} href={m.href} className="site-pill" style={pill}>
              {m.label}
            </a>
          ))}
        </nav>
        {session ? (
          <span className="site-actions" style={{ display: "inline-flex", alignItems: "center", gap: "10px" }}>
            <CartButton style={{ ...round, background: "#c9962f", color: "#15263b" }} />
            <a href="/account" aria-label="Личный кабинет" title="Личный кабинет" style={{ ...round, background: "rgba(12,22,36,.38)", color: "#f3e9d8" }}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <circle cx="12" cy="8" r="4" />
                <path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" />
              </svg>
            </a>
          </span>
        ) : (
          <a href="/login" className="site-actions" style={{ display: "inline-flex", alignItems: "center", gap: "8px", minHeight: "44px", padding: "0 22px", border: "1.5px solid #c9962f", borderRadius: "999px", background: "#c9962f", color: "#15263b", textDecoration: "none", fontWeight: 800, fontSize: "16px" }}>
            Войти
          </a>
        )}
      </div>
    </header>
  );
}
