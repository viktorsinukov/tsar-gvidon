import type { Metadata } from "next";
import Link from "next/link";
import { FaqList } from "@/components/FaqList";
import { PublicHeader } from "@/components/PublicHeader";
import { CLIENT_FAQ, HOW_STEPS } from "@/content/site";

export const metadata: Metadata = {
  title: "Как арендовать мобильную баню с доставкой",
  description: "Выбор бани, заявка, подтверждение за 10 минут, доставка, фото-акты и возврат залога — как работает «Царь Гвидон».",
  alternates: { canonical: "/kak-eto-rabotaet" },
};

export default function HowItWorks() {
  return (
    <>
      <PublicHeader />
      <main className="mx-auto max-w-3xl px-6 py-12">
        <h1 className="font-display mb-3 text-4xl text-navy">Как это работает</h1>
        <p className="mb-10 text-lg text-ink/70">Мобильная баня приезжает к вам на дачу, во двор или на базу отдыха. Мы соединяем вас с проверенными владельцами и следим, чтобы всё прошло честно.</p>
        <ol className="mb-12 flex flex-col gap-6" data-testid="how-steps">
          {HOW_STEPS.map((s, i) => (
            <li key={s.title} className="flex gap-4">
              <span className="font-display w-10 shrink-0 text-4xl text-gold">{i + 1}</span>
              <div>
                <h2 className="text-xl font-semibold text-navy">{s.title}</h2>
                <p className="mt-1 text-ink/80">{s.text}</p>
              </div>
            </li>
          ))}
        </ol>
        <div className="mb-12 flex flex-wrap gap-3">
          <Link href="/" className="btn inline-flex items-center rounded-full bg-navy px-6 font-semibold text-paper">
            Найти баню
          </Link>
          <Link href="/arenda-bani" className="btn inline-flex items-center rounded-full border border-navy/30 px-6 text-navy">
            Аренда бани по городам
          </Link>
        </div>
        <h2 className="font-display mb-4 text-2xl text-navy">Частые вопросы</h2>
        <FaqList items={CLIENT_FAQ.slice(0, 5)} />
        <p className="mt-4">
          <Link href="/voprosy" className="text-navy underline">
            Все вопросы и ответы
          </Link>
        </p>
      </main>
    </>
  );
}
