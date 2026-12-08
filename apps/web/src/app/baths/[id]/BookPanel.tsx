"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { EXTRA_CATEGORIES, type ExtraCategory } from "@gvidon/shared";
import { rub } from "@/lib/format";

interface Extra {
  id: string;
  category: string;
  title: string;
  price: number;
}

export function BookPanel({
  bathId,
  query,
  summary,
  extras,
}: {
  bathId: string;
  query: string;
  summary: { total: number; rental: number; delivery: number; label: string; deposit: number; self: boolean; from: string; to: string; addr: string };
  extras: Extra[];
}) {
  const [qty, setQty] = useState<Record<string, number>>({});
  const extrasTotal = useMemo(() => extras.reduce((s, e) => s + e.price * (qty[e.id] ?? 0), 0), [extras, qty]);
  const ex = Object.entries(qty)
    .filter(([, n]) => n > 0)
    .map(([id, n]) => `${id}:${n}`)
    .join(",");
  const byCat = extras.reduce<Record<string, Extra[]>>((acc, e) => ((acc[e.category] ??= []).push(e), acc), {});

  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-navy/10 bg-white p-5">
      <div>
        <p className="text-3xl font-semibold text-navy" data-testid="offer-total">
          {rub(summary.total + extrasTotal)}
        </p>
        <p className="text-sm text-ink/70">+ залог {rub(summary.deposit)}</p>
      </div>
      <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-sm">
        <dt>Аренда, {summary.label}</dt>
        <dd>{rub(summary.rental)}</dd>
        <dt>{summary.self ? "Самовывоз" : "Доставка и забор"}</dt>
        <dd>{rub(summary.delivery)}</dd>
        {extrasTotal > 0 && (
          <>
            <dt>Допы</dt>
            <dd>{rub(extrasTotal)}</dd>
          </>
        )}
      </dl>
      <p className="text-xs text-ink/70">
        {summary.from.replace("T", " ")} → {summary.to.replace("T", " ")} (МСК){summary.addr && ` · ${summary.addr}`}
      </p>

      {extras.length > 0 && (
        <fieldset className="flex flex-col gap-3 border-t border-navy/10 pt-3">
          <legend className="pt-3 font-semibold text-navy">Добавить к заказу</legend>
          {Object.entries(byCat).map(([cat, items]) => (
            <div key={cat}>
              <p className="text-xs font-medium uppercase tracking-wide text-ink/70">{EXTRA_CATEGORIES[cat as ExtraCategory]}</p>
              {items.map((e) => (
                <div key={e.id} className="flex items-center justify-between gap-2 py-1 text-sm">
                  <span>
                    {e.title} · {rub(e.price)}
                  </span>
                  <span className="flex items-center gap-1">
                    <button type="button" className="btn w-9 rounded-full border border-navy/20" aria-label={`Убрать ${e.title}`} onClick={() => setQty((q) => ({ ...q, [e.id]: Math.max(0, (q[e.id] ?? 0) - 1) }))}>
                      −
                    </button>
                    <span className="w-6 text-center" data-testid={`qty-${e.title}`}>
                      {qty[e.id] ?? 0}
                    </span>
                    <button type="button" className="btn w-9 rounded-full border border-navy/20" aria-label={`Добавить ${e.title}`} onClick={() => setQty((q) => ({ ...q, [e.id]: Math.min(20, (q[e.id] ?? 0) + 1) }))}>
                      +
                    </button>
                  </span>
                </div>
              ))}
            </div>
          ))}
        </fieldset>
      )}

      <Link
        href={`/checkout?bath=${bathId}&${query}${ex ? `&ex=${encodeURIComponent(ex)}` : ""}`}
        className="btn sticky bottom-3 inline-flex items-center justify-center rounded-full bg-gold px-6 font-semibold text-navy"
      >
        Заказать
      </Link>
      <p className="text-xs text-ink/70">Оплата — после подтверждения владельцем (онлайн-оплата появится позже).</p>
    </div>
  );
}
