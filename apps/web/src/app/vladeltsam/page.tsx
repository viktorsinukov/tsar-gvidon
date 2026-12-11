import type { Metadata } from "next";
import Link from "next/link";
import { DEFAULT_SETTINGS, TARIFF_INFO, formatRub } from "@gvidon/shared";
import { FaqList } from "@/components/FaqList";
import { JsonLd, faqLd } from "@/components/JsonLd";
import { PublicHeader } from "@/components/PublicHeader";
import { OWNER_FAQ, OWNER_SERVICES } from "@/content/site";

export const metadata: Metadata = {
  title: "Сдавайте мобильную баню в аренду — для владельцев",
  description: "Заявки от клиентов, подтверждение в Telegram, доставка водителями, выплаты раз в 14 дней. Размещение бесплатно, комиссия от 7 %.",
  alternates: { canonical: "/vladeltsam" },
};

const BENEFITS = [
  { t: "Заявки без звонков", d: "Клиент видит итоговую цену с доставкой и отправляет заявку — вы подтверждаете одной кнопкой в кабинете или в Telegram." },
  { t: "Календарь без накладок", d: "Брони с сайта, свои заказы и календарь Авито — в одном месте. Двойных броней не бывает: это запрещено на уровне базы." },
  { t: "Доставка — не обязательно вы", d: "Отдайте доставку или забор водителю портала. Он получит деньги за плечо, вы — аренду." },
  { t: "Защита бани", d: "Залог клиента, фото-акты при выдаче и заборе с подписью кодом из SMS, удержание за уборку и повреждения." },
  { t: "Прозрачные выплаты", d: "Каждое начисление и удержание видно в кабинете. Выплаты — раз в 14 дней." },
  { t: "Клиенты приводят клиентов", d: "Реферальная ссылка и QR для таблички в бане: 1 000 ₽ к выплате за каждого нового клиента." },
];

export default function ForOwners() {
  return (
    <>
      <PublicHeader />
      <JsonLd data={faqLd(OWNER_FAQ)} />
      <main>
        <section className="bg-navy text-paper">
          <div className="mx-auto max-w-[1240px] px-6 py-14">
            <h1 className="font-display max-w-3xl text-4xl leading-tight sm:text-5xl">Сдавайте мобильную баню — заявки приходят сами</h1>
            <p className="mt-4 max-w-2xl text-lg text-paper/80">Бочки, квадро, бани на колёсах, чаны и купели. Размещение бесплатно, комиссия от 7 % только с завершённых заказов.</p>
            <Link href="/become-owner" className="btn mt-8 inline-flex items-center rounded-full bg-gold px-6 font-semibold text-navy" data-testid="owner-cta">
              Подключить баню
            </Link>
          </div>
        </section>
        <section className="mx-auto grid max-w-[1240px] gap-4 px-6 py-12 md:grid-cols-3">
          {BENEFITS.map((b) => (
            <div key={b.t} className="rounded-2xl bg-white p-5">
              <h2 className="text-lg font-semibold text-navy">{b.t}</h2>
              <p className="mt-1 text-ink/75">{b.d}</p>
            </div>
          ))}
        </section>
        <section className="bg-paper">
          <div className="mx-auto max-w-[1240px] px-6 py-12">
            <h2 className="font-display mb-6 text-3xl text-navy">Тарифы</h2>
            <div className="grid gap-4 md:grid-cols-3" data-testid="tariffs">
              {Object.values(TARIFF_INFO).map((t) => (
                <div key={t.title} className="rounded-2xl bg-white p-5">
                  <h3 className="text-lg font-semibold text-navy">{t.title}</h3>
                  <p className="font-display mt-2 text-3xl text-gold">{t.commission}</p>
                  <p className="text-sm text-ink/70">{t.fee ? `+ ${formatRub(t.fee)} в месяц` : "без абонплаты"}</p>
                  <ul className="mt-3 list-inside list-disc text-sm text-ink/80">
                    {t.features.map((f) => (
                      <li key={f}>{f}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
            <p className="mt-4 text-sm text-ink/70" data-testid="delivery-commission">
              Комиссия тарифа — с аренды и допов. С доставки — {DEFAULT_SETTINGS.deliveryCommissionBp / 100} %, кто бы ни вёз: вы сами или водитель портала.
            </p>
            <h3 className="mb-3 mt-10 text-xl font-semibold text-navy">Платные услуги по желанию</h3>
            <ul className="grid gap-2 md:grid-cols-2">
              {OWNER_SERVICES.map((s) => (
                <li key={s.title} className="flex flex-wrap justify-between gap-2 rounded-xl bg-white px-4 py-3 text-sm">
                  <span>
                    <b>{s.title}</b> — {s.hint}
                  </span>
                  <span className="text-ink/70">{s.price}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>
        <section className="mx-auto max-w-3xl px-6 py-12">
          <h2 className="font-display mb-6 text-3xl text-navy">Как подключиться</h2>
          <ol className="list-inside list-decimal space-y-2 text-ink/85">
            <li>Войдите по номеру телефона и укажите правовой статус и ИНН (самозанятый, ИП или ООО).</li>
            <li>Добавьте баню за 4 шага: цены, что внутри, комплект, правила и зона доставки. Нужно минимум 3 фото.</li>
            <li>Модератор проверит карточку — обычно в течение дня.</li>
            <li>Подключите Telegram и синхронизацию с Авито — и принимайте заявки.</li>
          </ol>
          <h2 className="font-display mb-4 mt-12 text-3xl text-navy">Вопросы владельцев</h2>
          <FaqList items={OWNER_FAQ} />
          <Link href="/become-owner" className="btn mt-8 inline-flex items-center rounded-full bg-navy px-6 font-semibold text-paper">
            Подключить баню
          </Link>
        </section>
      </main>
    </>
  );
}
