"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, Button, Notice } from "@/components/ui";

interface Leg {
  leg: "delivery" | "pickup";
  status: string;
  amount: number;
  price: number | null;
  driver: { name: string; phone: string } | null;
  offers: { id: string; price: number; driverName: string }[];
}

const rub = (k: number) => `${Math.round(k / 100).toLocaleString("ru-RU")} ₽`;
const ERR: Record<string, string> = { taken: "Водитель уже назначен.", wrong_status: "Это плечо уже нельзя передать водителю." };

/** Логистика у владельца: по каждому плечу «сам / водитель портала», решения по встречной цене. */
export function LogisticsPanel({ orderId, legs }: { orderId: string; legs: { leg: "delivery" | "pickup"; amount: number; trip: Leg | null }[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(url: string, body: unknown) {
    setBusy(true);
    setError(null);
    const r = await api<{ error?: string }>(url, "POST", body);
    setBusy(false);
    if (!r.ok) return setError(ERR[r.data.error ?? ""] ?? "Не получилось.");
    router.refresh();
  }

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-navy/10 bg-white p-4" data-testid="logistics">
      <h2 className="font-semibold text-navy">Логистика</h2>
      {legs.map(({ leg, amount, trip }) => {
        const title = leg === "delivery" ? "Доставка" : "Забор";
        const searching = trip?.status === "searching";
        const assigned = trip?.status === "assigned" || trip?.status === "done";
        return (
          <div key={leg} className="flex flex-col gap-2 border-t border-navy/10 pt-3 first:border-0 first:pt-0" data-testid={`leg-${leg}`}>
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <b>{title}</b>
              <span>оплачено клиентом {rub(amount)}</span>
              <span className="rounded-full bg-paper px-2 py-0.5 text-xs" data-testid="leg-status">
                {assigned ? `водитель: ${trip?.driver?.name ?? ""}, ${trip?.driver?.phone ?? ""}${trip?.price && trip.price !== amount ? ` · ${rub(trip.price)}` : ""}` : searching ? "ищем водителя" : "везу сам"}
              </span>
              {!trip || trip.status === "cancelled" ? (
                <Button variant="secondary" disabled={busy} onClick={() => void run(`/api/orders/${orderId}/logistics`, { leg, mode: "portal" })}>
                  Найти водителя портала
                </Button>
              ) : searching ? (
                <Button variant="secondary" disabled={busy} onClick={() => void run(`/api/orders/${orderId}/logistics`, { leg, mode: "self" })}>
                  Повезу сам
                </Button>
              ) : null}
            </div>
            {searching &&
              trip.offers.map((o) => (
                <div key={o.id} className="flex flex-wrap items-center gap-3 rounded-xl bg-paper p-3 text-sm" data-testid="offer">
                  <span>
                    {o.driverName} предлагает <b>{rub(o.price)}</b>
                    {o.price > amount && ` — разница ${rub(o.price - amount)} удержится из вашей выплаты`}
                  </span>
                  <Button disabled={busy} onClick={() => void run(`/api/offers/${o.id}`, { accept: true })}>
                    Принять
                  </Button>
                  <Button variant="secondary" disabled={busy} onClick={() => void run(`/api/offers/${o.id}`, { accept: false })}>
                    Отклонить
                  </Button>
                </div>
              ))}
          </div>
        );
      })}
      {error && (
        <Notice kind="error" testId="form-error">
          {error}
        </Notice>
      )}
    </section>
  );
}
