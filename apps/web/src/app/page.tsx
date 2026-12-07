import Image from "next/image";
import Link from "next/link";
import { SiteMenu } from "@/components/SiteMenu";
import hero from "@/assets/hero-tsar.webp";
import { SearchForm } from "@/components/search/SearchForm";

const STEPS = [
  { t: "Выберите баню", d: "Укажите адрес и даты — покажем только свободные бани с итоговой ценой и доставкой." },
  { t: "Отправьте заявку", d: "Владелец подтвердит её за 10 минут. Отмена больше чем за 12 часов — бесплатно." },
  { t: "Парьтесь", d: "Баню привезут, подключат и заберут. Залог вернётся после сдачи." },
];

export default function HomePage() {
  return (
    <main>
      <section className="relative isolate overflow-hidden bg-navy text-paper">
        <Image
          src={hero}
          alt="Царь в банной шапке-короне с веником выходит из бани-бочки на прицепе у озера на закате"
          priority
          placeholder="blur"
          fill
          sizes="100vw"
          className="-z-20 object-cover object-[72%_center]"
          data-testid="hero-image"
        />
        <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-r from-navy via-navy/85 to-navy/10 max-md:bg-gradient-to-b max-md:from-navy/90 max-md:via-navy/70 max-md:to-navy/95" />
        <div className="mx-auto flex min-h-[560px] max-w-6xl flex-col px-6 pb-14 pt-5 md:min-h-[620px]">
          <SiteMenu />
          <div className="flex max-w-xl flex-1 flex-col justify-center gap-5 py-10">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gold-soft">Аренда бань-бочек и чанов с доставкой</p>
            <h1 className="font-display text-5xl leading-[1.05] drop-shadow sm:text-6xl">Баня приедет к вам</h1>
            <p className="text-lg text-paper/85">Укажите адрес и даты — покажем свободные бани рядом с итоговой ценой вместе с доставкой. Залог отдельно, он вернётся после сдачи бани.</p>
          </div>
        </div>
      </section>

      <section id="poisk" className="scroll-mt-4 bg-navy">
        <div className="mx-auto max-w-6xl px-6 pb-12 pt-2">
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
