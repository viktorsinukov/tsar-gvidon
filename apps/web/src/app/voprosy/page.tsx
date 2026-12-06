import type { Metadata } from "next";
import { FaqList } from "@/components/FaqList";
import { JsonLd, faqLd } from "@/components/JsonLd";
import { PublicHeader } from "@/components/PublicHeader";
import { CLIENT_FAQ, OWNER_FAQ } from "@/content/site";

export const metadata: Metadata = {
  title: "Вопросы и ответы — аренда мобильной бани",
  description: "Цена и залог, отмена, безопасность, телефоны, бонусы — ответы для клиентов и владельцев бань.",
  alternates: { canonical: "/voprosy" },
};

export default async function FaqPage() {
  return (
    <>
      <PublicHeader />
      <JsonLd data={faqLd([...CLIENT_FAQ, ...OWNER_FAQ])} />
      <main className="mx-auto max-w-3xl px-6 py-12">
        <h1 className="font-display mb-8 text-4xl text-navy">Вопросы и ответы</h1>
        <h2 className="mb-3 text-xl font-semibold text-navy">Клиентам</h2>
        <FaqList items={CLIENT_FAQ} testId="faq-clients" />
        <h2 className="mb-3 mt-10 text-xl font-semibold text-navy">Владельцам бань</h2>
        <FaqList items={OWNER_FAQ} testId="faq-owners" />
        <p className="mt-10 text-ink/70">Не нашли ответ? Напишите в чат заказа или в поддержку из профиля.</p>
      </main>
    </>
  );
}
