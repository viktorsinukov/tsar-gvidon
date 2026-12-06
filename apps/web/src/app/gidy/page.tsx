import type { Metadata } from "next";
import Link from "next/link";
import { PublicHeader } from "@/components/PublicHeader";
import { GUIDES } from "@/content/guides";

export const metadata: Metadata = {
  title: "Гиды по аренде мобильной бани",
  description: "Как выбрать баню, подготовить участок, что взять с собой и как париться с детьми.",
  alternates: { canonical: "/gidy" },
};

export default function GuidesIndex() {
  return (
    <>
      <PublicHeader />
      <main className="mx-auto max-w-3xl px-6 py-12">
        <h1 className="font-display mb-8 text-4xl text-navy">Гиды</h1>
        <ul className="flex flex-col gap-4" data-testid="guides">
          {GUIDES.map((g) => (
            <li key={g.slug}>
              <Link href={`/gidy/${g.slug}`} className="block rounded-2xl bg-white p-5 hover:shadow-sm">
                <h2 className="text-xl font-semibold text-navy">{g.title}</h2>
                <p className="mt-1 text-ink/70">{g.description}</p>
              </Link>
            </li>
          ))}
        </ul>
      </main>
    </>
  );
}
