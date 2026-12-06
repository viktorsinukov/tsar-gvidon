import Link from "next/link";
import { SearchForm } from "@/components/search/SearchForm";

const STEPS = [
  { t: "Выберите баню", d: "Укажите адрес и даты — покажем только свободные бани с итоговой ценой и доставкой." },
  { t: "Отправьте заявку", d: "Владелец подтвердит её за 10 минут. Отмена больше чем за 12 часов — бесплатно." },
  { t: "Парьтесь", d: "Баню привезут, подключат и заберут. Залог вернётся после сдачи." },
];

export default function HomePage() {
  return (
    <main>
      <section className="bg-navy text-paper">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-6 pb-12 pt-16">
          <div className="flex items-center justify-between">
            <p className="text-sm uppercase tracking-[0.2em] text-gold-soft">Царь Гвидон</p>
            <Link href="/account" className="btn inline-flex items-center rounded-full border border-paper/30 px-4 text-sm">
              Войти
            </Link>
          </div>
          <h1 className="font-display text-4xl leading-tight sm:text-6xl">Баня приедет к вам</h1>
          <p className="max-w-xl text-lg text-paper/80">Бочки, квадро, бани на колёсах, чаны и купели с доставкой. Итоговая цена с доставкой — сразу, залог отдельно.</p>
          <SearchForm />
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-6 py-14">
        <h2 className="font-display mb-8 text-3xl text-navy">Как это работает</h2>
        <ol className="grid gap-6 md:grid-cols-3">
          {STEPS.map((s, i) => (
            <li key={s.t} className="rounded-2xl bg-white p-6">
              <span className="font-display text-4xl text-gold">{i + 1}</span>
              <h3 className="mt-2 text-lg font-semibold text-navy">{s.t}</h3>
              <p className="mt-1 text-ink/70">{s.d}</p>
            </li>
          ))}
        </ol>
        <p className="mt-6 flex flex-wrap gap-4 text-navy">
          <Link href="/kak-eto-rabotaet" className="underline">
            Подробнее о том, как всё устроено
          </Link>
          <Link href="/voprosy" className="underline">
            Вопросы и ответы
          </Link>
          <Link href="/gidy" className="underline">
            Гиды: как выбрать баню и подготовить участок
          </Link>
        </p>
      </section>

      <section className="bg-paper">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-12">
          <div>
            <h2 className="font-display text-2xl text-navy">У вас есть баня?</h2>
            <p className="text-ink/70">Заказы, доставка и выплаты — в одном кабинете. Комиссия от 7 %.</p>
          </div>
          <Link href="/vladeltsam" className="btn inline-flex items-center rounded-full bg-navy px-6 font-semibold text-paper">
            Сдавать баню
          </Link>
        </div>
      </section>
    </main>
  );
}
