import type { Metadata } from "next";
import { track } from "@/server/metrics";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { cancellationSchedule, QUOTE_FAILURE_TEXT } from "@gvidon/shared";
import { priceOrder } from "@/server/orders";
import { currentSession } from "@/server/session";
import { mskToDate, parseQuery, toParams } from "@/lib/search";
import { dt, rub } from "@/lib/format";
import { CheckoutSubmit } from "./CheckoutSubmit";

export const metadata: Metadata = { title: "Оформление заявки" };
export const dynamic = "force-dynamic";

type Raw = Record<string, string | string[] | undefined>;

function parseExtras(raw: string): { id: string; qty: number }[] {
  return raw
    .split(",")
    .map((p) => p.split(":"))
    .filter(([id, n]) => /^[0-9a-f-]{36}$/i.test(id ?? "") && /^\d{1,2}$/.test(n ?? ""))
    .map(([id, n]) => ({ id: id as string, qty: Math.min(20, Math.max(1, Number(n))) }))
    .slice(0, 30);
}

export default async function CheckoutPage({ searchParams }: { searchParams: Promise<Raw> }) {
  const raw = await searchParams;
  const bathId = typeof raw.bath === "string" ? raw.bath : "";
  const exRaw = typeof raw.ex === "string" ? raw.ex : "";
  const q = parseQuery(raw);
  const self = `/checkout?bath=${bathId}&${toParams(q)}${exRaw ? `&ex=${encodeURIComponent(exRaw)}` : ""}`;

  // Вход внутри брони: после кода из SMS вернёмся сюда же.
  const session = await currentSession();
  if (!session) redirect(`/login?next=${encodeURIComponent(self)}`);

  const deliveryAt = mskToDate(q.from);
  const pickupAt = mskToDate(q.to);
  if (!/^[0-9a-f-]{36}$/i.test(bathId) || !deliveryAt || !pickupAt) notFound();
  const address = !q.self && q.lat !== null && q.lng !== null ? { text: q.addr || "Адрес клиента", lat: q.lat, lng: q.lng } : null;
  const extras = parseExtras(exRaw);
  const priced = await priceOrder({ bathId, deliveryAt, pickupAt, selfPickup: q.self, address, extras, comment: "" });
  if ("error" in priced) notFound();
  const { bath, chosen, quote } = priced;
  await track("checkout_view");

  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-6 px-6 py-10">
      <Link href={`/baths/${bath.id}?${toParams(q)}`} className="text-sm text-navy underline">
        ← {bath.title}
      </Link>
      <h1 className="font-display text-3xl text-navy">Заявка на баню</h1>

      {!quote.ok ? (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-red-800">
          {QUOTE_FAILURE_TEXT[quote.reason]}
        </p>
      ) : (
        <>
          <section className="rounded-2xl bg-white p-5">
            <h2 className="mb-1 text-lg font-semibold text-navy">{bath.title}</h2>
            <p className="mb-4 text-sm text-ink/70">
              {dt(deliveryAt)} → {dt(pickupAt)} · {q.self ? "самовывоз" : q.addr}
            </p>
            <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm" data-testid="checkout-lines">
              <dt>Аренда, {quote.rental.mode === "hourly" ? `${quote.rental.units} ч` : `${quote.rental.units} сут.`}</dt>
              <dd>{rub(quote.rental.total)}</dd>
              {quote.delivery && (
                <>
                  <dt>Доставка, {quote.delivery.km} км{quote.delivery.night ? " (вне окон)" : ""}</dt>
                  <dd>{rub(quote.delivery.total)}</dd>
                </>
              )}
              {quote.pickup && (
                <>
                  <dt>Забор, {quote.pickup.km} км{quote.pickup.night ? " (вне окон)" : ""}</dt>
                  <dd>{rub(quote.pickup.total)}</dd>
                </>
              )}
              {chosen.map((e) => (
                <div key={e.id} className="contents">
                  <dt>
                    {e.title} × {e.qty}
                  </dt>
                  <dd>{rub(e.price * e.qty)}</dd>
                </div>
              ))}
              <dt className="border-t border-navy/10 pt-2 font-semibold">Итого</dt>
              <dd className="border-t border-navy/10 pt-2 font-semibold" data-testid="checkout-total">
                {rub(quote.orderTotal)}
              </dd>
              <dt className="text-ink/60">Залог (вернётся после сдачи)</dt>
              <dd className="text-ink/60">{rub(quote.deposit)}</dd>
            </dl>
          </section>

          <CancellationScale deliveryAt={deliveryAt} total={quote.orderTotal} />

          <CheckoutSubmit
            payload={{
              bathId: bath.id,
              deliveryAt: deliveryAt.toISOString(),
              pickupAt: pickupAt.toISOString(),
              selfPickup: q.self,
              address,
              extras,
            }}
          />
        </>
      )}
    </main>
  );
}

function CancellationScale({ deliveryAt, total }: { deliveryAt: Date; total: number }) {
  const s = cancellationSchedule(deliveryAt, total);
  return (
    <section className="rounded-2xl bg-paper p-5 text-sm" data-testid="cancellation-scale">
      <h2 className="mb-2 font-semibold text-navy">Если планы изменятся</h2>
      <ul className="flex flex-col gap-1">
        <li>до {dt(s.freeUntil)} — отмена бесплатно;</li>
        <li>
          до {dt(s.midUntil)} — удержим {rub(s.midRetained)} (15 %);
        </li>
        <li>позже — удержим {rub(s.lateRetained)} (30 %).</li>
      </ul>
    </section>
  );
}
