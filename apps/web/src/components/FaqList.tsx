import type { Faq } from "@/content/site";

export function FaqList({ items, testId }: { items: Faq[]; testId?: string }) {
  return (
    <div className="flex flex-col gap-2" data-testid={testId}>
      {items.map((f) => (
        <details key={f.q} className="group rounded-xl bg-white p-4 open:shadow-sm">
          <summary className="cursor-pointer list-none font-semibold text-navy marker:hidden">
            <span className="mr-2 inline-block text-gold transition group-open:rotate-90">›</span>
            {f.q}
          </summary>
          <p className="mt-2 text-ink/80">{f.a}</p>
        </details>
      ))}
    </div>
  );
}
