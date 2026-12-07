import Link from "next/link";
import { LEGAL_DOCS } from "@/content/legal";
import { Logo } from "./Logo";

export function SiteFooter() {
  return (
    <footer className="mt-16 bg-navy text-paper/80">
      <div className="mx-auto flex max-w-6xl flex-wrap gap-x-8 gap-y-3 px-6 py-8 text-sm">
        <span className="w-full">
          <Logo size={36} />
        </span>
        <Link href="/arenda-bani" className="hover:text-gold-soft">
          Аренда бани по городам
        </Link>
        <Link href="/kak-eto-rabotaet" className="hover:text-gold-soft">
          Как это работает
        </Link>
        <Link href="/voprosy" className="hover:text-gold-soft">
          Вопросы
        </Link>
        <Link href="/gidy" className="hover:text-gold-soft">
          Гиды
        </Link>
        <Link href="/vladeltsam" className="hover:text-gold-soft">
          Владельцам бань
        </Link>
        <Link href="/become-driver" className="hover:text-gold-soft">
          Водителям
        </Link>
        {LEGAL_DOCS.map((d) => (
          <Link key={d.slug} href={`/legal/${d.slug}`} className="hover:text-gold-soft">
            {d.title}
          </Link>
        ))}
      </div>
    </footer>
  );
}
