import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LEGAL_DOCS, legalDoc } from "@/content/legal";

export function generateStaticParams() {
  return LEGAL_DOCS.map((d) => ({ doc: d.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ doc: string }> }): Promise<Metadata> {
  const d = legalDoc((await params).doc);
  return { title: d?.title ?? "Документ", description: d ? `${d.title} сервиса аренды мобильных бань «Царь Гвидон».` : undefined, alternates: d ? { canonical: `/legal/${d.slug}` } : undefined };
}

export default async function LegalPage({ params }: { params: Promise<{ doc: string }> }) {
  const d = legalDoc((await params).doc);
  if (!d) notFound();
  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <Link href="/" className="text-sm text-navy underline">
        ← На главную
      </Link>
      <h1 className="font-display mb-4 mt-4 text-3xl text-navy">{d.title}</h1>
      <p className="mb-8 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900" data-testid="legal-draft">
        Проект документа. Окончательная редакция будет опубликована после согласования с юристом.
      </p>
      {d.sections.map((s) => (
        <section key={s.h} className="mb-6">
          <h2 className="mb-2 text-lg font-semibold text-navy">{s.h}</h2>
          {s.p.map((p, i) => (
            <p key={i} className="mb-2 leading-relaxed">
              {p}
            </p>
          ))}
        </section>
      ))}
      <nav className="mt-10 flex flex-wrap gap-4 text-sm">
        {LEGAL_DOCS.filter((x) => x.slug !== d.slug).map((x) => (
          <Link key={x.slug} href={`/legal/${x.slug}`} className="text-navy underline">
            {x.title}
          </Link>
        ))}
      </nav>
    </main>
  );
}
