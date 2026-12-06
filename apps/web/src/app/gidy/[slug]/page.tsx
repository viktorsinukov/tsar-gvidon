import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/JsonLd";
import { PublicHeader } from "@/components/PublicHeader";
import { GUIDES, guideBySlug } from "@/content/guides";

export function generateStaticParams() {
  return GUIDES.map((g) => ({ slug: g.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const g = guideBySlug((await params).slug);
  if (!g) return {};
  return { title: g.title, description: g.description, alternates: { canonical: `/gidy/${g.slug}` }, openGraph: { title: g.title, description: g.description, type: "article" } };
}

export default async function GuidePage({ params }: { params: Promise<{ slug: string }> }) {
  const g = guideBySlug((await params).slug);
  if (!g) notFound();
  const others = GUIDES.filter((x) => x.slug !== g.slug);
  return (
    <>
      <PublicHeader />
      <JsonLd data={{ "@context": "https://schema.org", "@type": "Article", headline: g.title, description: g.description, dateModified: g.updated, inLanguage: "ru", publisher: { "@type": "Organization", name: "Царь Гвидон" } }} />
      <main className="mx-auto max-w-3xl px-6 py-12">
        <Link href="/gidy" className="text-sm text-navy underline">
          ← Все гиды
        </Link>
        <article className="mt-4">
          <h1 className="font-display mb-3 text-4xl leading-tight text-navy">{g.title}</h1>
          <p className="mb-8 text-lg text-ink/70">{g.description}</p>
          {g.sections.map((s) => (
            <section key={s.h} className="mb-6">
              <h2 className="mb-2 text-2xl font-semibold text-navy">{s.h}</h2>
              {s.p.map((p) => (
                <p key={p.slice(0, 40)} className="mb-3 leading-relaxed text-ink/85">
                  {p}
                </p>
              ))}
            </section>
          ))}
        </article>
        <div className="mt-10 rounded-2xl bg-paper p-6">
          <p className="mb-3 font-semibold text-navy">Готовы попариться?</p>
          <Link href="/" className="btn inline-flex items-center rounded-full bg-navy px-6 font-semibold text-paper">
            Найти баню с доставкой
          </Link>
        </div>
        <h2 className="mb-3 mt-10 text-xl font-semibold text-navy">Ещё гиды</h2>
        <ul className="list-inside list-disc text-navy">
          {others.map((o) => (
            <li key={o.slug}>
              <Link href={`/gidy/${o.slug}`} className="underline">
                {o.title}
              </Link>
            </li>
          ))}
        </ul>
      </main>
    </>
  );
}
