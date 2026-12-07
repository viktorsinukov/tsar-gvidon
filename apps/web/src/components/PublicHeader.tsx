import Link from "next/link";
import { Logo } from "./Logo";

/** Шапка публичных страниц. */
export function PublicHeader() {
  return (
    <header className="bg-navy text-paper">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-5 px-6 py-3 text-sm">
        <Link href="/" aria-label="Царь Гвидон — на главную">
          <Logo size={36} tagline={false} />
        </Link>
        <nav className="flex flex-wrap gap-4">
          <Link href="/kak-eto-rabotaet" className="hover:text-gold-soft">
            Как это работает
          </Link>
          <Link href="/voprosy" className="hover:text-gold-soft">
            Вопросы
          </Link>
          <Link href="/vladeltsam" className="hover:text-gold-soft">
            Владельцам
          </Link>
          <Link href="/gidy" className="hover:text-gold-soft">
            Гиды
          </Link>
        </nav>
        <Link href="/account" className="btn ml-auto inline-flex items-center rounded-full border border-paper/30 px-4">
          Войти
        </Link>
      </div>
    </header>
  );
}
