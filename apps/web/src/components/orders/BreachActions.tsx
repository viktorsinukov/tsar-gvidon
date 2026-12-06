"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, Button, Field, Input, Notice } from "@/components/ui";
import { dt, rub } from "@/lib/format";

const ERR: Record<string, string> = {
  too_early: "Сообщить можно через час после времени доставки.",
  too_late: "Время доставки уже прошло.",
  wrong_status: "Статус заказа уже изменился.",
  act_started: "Рейс уже начат — отказаться нельзя, свяжитесь с поддержкой.",
  dates_taken: "Эти даты у бани только что заняли — выберите другую.",
  bath_not_found: "Вариант больше недоступен — обновите страницу.",
  too_many_pending: "У вас уже 5 заявок в ожидании.",
};

function useRun() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run<T extends { error?: string }>(url: string, body?: unknown): Promise<T | null> {
    setBusy(true);
    setError(null);
    const r = await api<T>(url, "POST", body);
    setBusy(false);
    if (!r.ok) {
      setError(ERR[r.data.error ?? ""] ?? "Не получилось.");
      return null;
    }
    router.refresh();
    return r.data;
  }
  return { busy, error, run, router };
}

const Err = ({ e }: { e: string | null }) =>
  e ? (
    <Notice kind="error" testId="form-error">
      {e}
    </Notice>
  ) : null;

/** Владелец: отказаться от подтверждённого заказа (срыв, штраф 15 %). */
export function OwnerWithdraw({ orderId, penalty }: { orderId: string; penalty: number }) {
  const { busy, error, run } = useRun();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  if (!open)
    return (
      <Button variant="secondary" className="self-start" onClick={() => setOpen(true)}>
        Отказаться от заказа
      </Button>
    );
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-red-200 bg-red-50 p-4" data-testid="owner-withdraw">
      <p className="text-sm text-red-900">
        Отказ от подтверждённого заказа — это срыв: штраф {rub(penalty)} (15 %) удержится из ближайшей выплаты, клиенту предложим замену.
      </p>
      <Field label="Причина">
        <Input value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
      </Field>
      <Err e={error} />
      <div className="flex gap-2">
        <Button variant="danger" disabled={busy || reason.trim().length < 5} onClick={() => void run(`/api/orders/${orderId}/withdraw`, { reason })}>
          Отказаться и принять штраф
        </Button>
        <Button variant="secondary" onClick={() => setOpen(false)}>
          Не отказываться
        </Button>
      </div>
    </section>
  );
}

/** Клиент: баню не привезли. */
export function NoDelivery({ orderId }: { orderId: string }) {
  const { busy, error, run } = useRun();
  return (
    <section className="flex flex-col gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-4">
      <p className="text-sm">Баню так и не привезли? Отметим заказ сорванным, начислим штраф виновному и подберём замену.</p>
      <Err e={error} />
      <Button variant="danger" className="self-start" disabled={busy} onClick={() => void run(`/api/orders/${orderId}/no-delivery`)}>
        Баню не привезли
      </Button>
    </section>
  );
}

export interface ReplacementItem {
  id: string;
  title: string;
  capacity: number | null;
  total: number;
  photoId: string | null;
}

/** Замена для сорванного заказа — те же адрес и даты, бронь одним нажатием. */
export function Replacements({ orderId, items, deliveryAt, pickupAt, shifted }: { orderId: string; items: ReplacementItem[]; deliveryAt: string; pickupAt: string; shifted: boolean }) {
  const { busy, error, run, router } = useRun();
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-navy/10 bg-white p-4" data-testid="replacements">
      <h2 className="font-semibold text-navy">Замена</h2>
      <p className="text-sm text-ink/70">
        {dt(deliveryAt)} — {dt(pickupAt)}, тот же адрес.{shifted && " Исходное время уже не успеть — сдвинули на ближайшее возможное."}
      </p>
      {items.length === 0 ? (
        <p className="text-sm" data-testid="no-replacements">
          Свободных бань на эти даты рядом нет. <a href="/" className="underline">Подобрать на другие даты</a>
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((b) => (
            <li key={b.id} className="flex flex-wrap items-center gap-3 rounded-xl bg-paper p-3" data-testid="replacement">
              {b.photoId && (
                // eslint-disable-next-line @next/next/no-img-element -- фото опубликованной бани
                <img src={`/api/media/${b.photoId}`} alt="" className="h-14 w-20 rounded object-cover" />
              )}
              <a href={`/baths/${b.id}`} className="font-medium text-navy underline" target="_blank" rel="noopener noreferrer">
                {b.title}
              </a>
              {b.capacity && <span className="text-sm text-ink/70">до {b.capacity} чел.</span>}
              <span className="ml-auto font-semibold">{rub(b.total)}</span>
              <Button
                disabled={busy}
                onClick={async () => {
                  const r = await run<{ id?: string; error?: string }>(`/api/orders/${orderId}/replace`, { bathId: b.id });
                  if (r?.id) router.push(`/account/orders/${r.id}`);
                }}
              >
                Забронировать замену
              </Button>
            </li>
          ))}
        </ul>
      )}
      <Err e={error} />
    </section>
  );
}

/** Водитель: отказаться от рейса. */
export function DriverWithdraw({ tripId, paid }: { tripId: string; paid: boolean }) {
  const { busy, error, run, router } = useRun();
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="flex flex-col gap-2" data-testid="driver-withdraw">
      {!confirm ? (
        <Button variant="secondary" className="self-start" onClick={() => setConfirm(true)}>
          Отказаться от рейса
        </Button>
      ) : (
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-red-50 p-3 text-sm text-red-900">
          <span>{paid ? "До рейса меньше суток: штраф 5 000 ₽, после второго срыва — блокировка." : "До рейса больше суток — отказ без штрафа."}</span>
          <Button
            variant="danger"
            disabled={busy}
            onClick={async () => {
              const r = await run(`/api/trips/${tripId}/withdraw`);
              if (r) router.push("/driver/trips");
            }}
          >
            Отказаться
          </Button>
        </div>
      )}
      <Err e={error} />
    </div>
  );
}
