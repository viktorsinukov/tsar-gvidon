import Link from "next/link";

export default function HomePage() {
  return (
    <main>
      <section className="bg-navy text-paper">
        <div className="mx-auto flex max-w-5xl flex-col gap-6 px-6 py-20">
          <p className="text-sm uppercase tracking-[0.2em] text-gold-soft">Царь Гвидон</p>
          <h1 className="font-display text-4xl leading-tight sm:text-6xl">Баня приедет к вам</h1>
          <p className="max-w-xl text-lg text-paper/80">
            Бочки, квадро, бани на колёсах, чаны и купели с доставкой. Итоговая цена с доставкой — сразу, залог отдельно.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link href="/login" className="btn inline-flex items-center rounded-full bg-gold px-6 font-semibold text-navy">
              Войти по телефону
            </Link>
          </div>
        </div>
      </section>
      <section className="mx-auto max-w-5xl px-6 py-12 text-sm text-ink/70">
        <p>Сайт в разработке: этап 1 — основа (вход по телефону, роли, безопасность).</p>
      </section>
    </main>
  );
}
