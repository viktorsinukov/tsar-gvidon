import Link from "next/link";
import { Logo } from "./Logo";

export const MENU = [
  { href: "/#poisk", label: "Найти баню" },
  { href: "/sertifikaty", label: "Сертификаты" },
  { href: "/korporativy", label: "Корпоративы" },
  { href: "/vladeltsam", label: "Владельцам бань" },
] as const;

/** Верхняя строка сайта: логотип, меню (на телефоне — строкой под логотипом) и золотая кнопка «Войти». */
export function SiteMenu() {
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
      <Link href="/" aria-label="Царь Гвидон — на главную" className="shrink-0">
        <Logo size={44} />
      </Link>
      <nav aria-label="Главное меню" className="order-3 -mx-1 flex w-full gap-1 overflow-x-auto md:order-none md:mx-0 md:w-auto md:flex-1 md:justify-center">
        {MENU.map((m) => (
          <Link key={m.href} href={m.href} className="btn inline-flex shrink-0 items-center rounded-full px-3 text-sm text-paper/90 hover:bg-paper/10 hover:text-gold-soft md:px-4 md:text-[15px]">
            {m.label}
          </Link>
        ))}
      </nav>
      <Link href="/account" className="btn ml-auto inline-flex items-center rounded-full bg-gold px-5 text-sm font-semibold text-navy hover:bg-gold-soft md:ml-0">
        Войти
      </Link>
    </div>
  );
}
