import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { brandItem } from "@gvidon/shared";
import { brandQueue } from "@/server/brand";
import { requirePermission } from "@/server/staff";
import { BrandRowActions } from "./BrandRow";

export const metadata: Metadata = { title: "Фирменные допы: поставки" };

const fmt = new Intl.DateTimeFormat("ru-RU", { timeZone: "Europe/Moscow", day: "numeric", month: "long" });

/** Очередь закупок: владельцы купили фирменный инвентарь — назначить дату поставки и отметить доставку на стоянку. */
export default async function BrandQueuePage() {
  if (!(await requirePermission(await headers(), "brand.view"))) notFound();
  const rows = await brandQueue();
  return (
    <>
      <h1 className="font-display mb-2 text-3xl text-navy">Фирменные допы: поставки</h1>
      <p className="mb-6 text-sm text-ink/70">Владелец видит статус у себя: «Заказ в обработке» → «Ожидаем поставку · дата» → «Доставлено на стоянку».</p>
      {rows.length === 0 ? (
        <p className="text-ink/70" data-testid="brand-queue-empty">
          Поставок в работе нет.
        </p>
      ) : (
        <ul className="flex flex-col gap-3" data-testid="brand-queue">
          {rows.map((r) => {
            const item = brandItem(r.itemCode);
            const title = item?.title ?? r.itemCode;
            return (
              <li key={r.id} className="rounded-xl border border-navy/10 bg-white p-4" data-testid="brand-queue-row">
                <p className="font-semibold text-navy">
                  {title} · {r.qty} шт
                </p>
                <p className="mb-2 text-sm text-ink/70">
                  {r.owner.name ?? "Владелец"} · {r.status === "processing" ? "в обработке" : `ждёт поставку ${r.arrivesOn ? fmt.format(r.arrivesOn) : ""}`}
                </p>
                <BrandRowActions id={r.id} title={title} status={r.status} />
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
