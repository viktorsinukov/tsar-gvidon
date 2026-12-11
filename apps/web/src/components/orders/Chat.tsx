"use client";

import { HydrationGate } from "@/components/HydrationGate";
import { useCallback, useEffect, useRef, useState } from "react";

interface Msg {
  id: string;
  text: string;
  mine: boolean;
  system: boolean;
  filtered: boolean;
  at: string;
}

/** Чат по заказу. Обновляется раз в 4 секунды; контакты до открытия телефонов скрывает сервер. */
export function Chat({ orderId }: { orderId: string }) {
  const [items, setItems] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    const r = await fetch(`/api/orders/${orderId}/messages`, { cache: "no-store" });
    if (r.ok) setItems(((await r.json()) as { items: Msg[] }).items);
  }, [orderId]);

  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), 4000);
    return () => clearInterval(t);
  }, [load]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "nearest" });
  }, [items.length]);

  async function send() {
    if (!text.trim()) return;
    setBusy(true);
    setNote(null);
    const r = await fetch(`/api/orders/${orderId}/messages`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text }),
    });
    setBusy(false);
    if (!r.ok) return setNote(r.status === 429 ? "Слишком часто. Подождите минуту." : "Не удалось отправить.");
    const data = (await r.json()) as { filtered?: boolean };
    if (data.filtered) setNote("Контакты скрыты: обменяться телефонами можно будет за 3 часа до доставки.");
    setText("");
    await load();
  }

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-navy/10 bg-white p-4">
      <h2 className="font-semibold text-navy">Чат по заказу</h2>
      <div className="flex max-h-96 flex-col gap-2 overflow-y-auto" data-testid="chat-messages">
        {items.map((m) => (
          <div
            key={m.id}
            className={
              m.system
                ? "self-center rounded-lg bg-paper px-3 py-1 text-center text-xs text-ink/70"
                : `max-w-[80%] rounded-2xl px-3 py-2 text-sm ${m.mine ? "self-end bg-navy text-paper" : "self-start bg-paper"}`
            }
          >
            {m.text}
          </div>
        ))}
        <div ref={bottom} />
      </div>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <HydrationGate>
          <input
            aria-label="Сообщение"
            value={text}
            maxLength={2000}
            onChange={(e) => setText(e.target.value)}
            placeholder="Напишите сообщение"
            className="btn min-w-0 flex-1 rounded-full border border-navy/20 px-4"
          />
          <button type="submit" disabled={busy} className="btn rounded-full bg-navy px-5 text-paper disabled:opacity-60">
            Отправить
          </button>
        </HydrationGate>
      </form>
      {note && (
        <p className="text-xs text-amber-900" data-testid="chat-note">
          {note}
        </p>
      )}
    </section>
  );
}
