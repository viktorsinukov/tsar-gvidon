import { headers } from "next/headers";

/** Структурированные данные для поисковиков (schema.org). Nonce — под строгую CSP; «<» экранируется. */
export async function JsonLd({ data }: { data: Record<string, unknown> }) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const json = JSON.stringify(data).replace(/</g, "\\u003c");
  // eslint-disable-next-line no-restricted-syntax -- только JSON.stringify наших данных, «<» экранирован, тип не исполняется браузером
  return <script type="application/ld+json" nonce={nonce} dangerouslySetInnerHTML={{ __html: json }} />;
}

export function faqLd(items: { q: string; a: string }[]) {
  return { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: items.map((i) => ({ "@type": "Question", name: i.q, acceptedAnswer: { "@type": "Answer", text: i.a } })) };
}
