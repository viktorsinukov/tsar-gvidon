"use client";

import { HydrationGate } from "@/components/HydrationGate";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, Button, Field, Notice, Textarea } from "@/components/ui";

export function ReviewForm({ orderId }: { orderId: string }) {
  const router = useRouter();
  const [rating, setRating] = useState(5);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function send() {
    setBusy(true);
    const r = await api(`/api/orders/${orderId}/review`, "POST", { rating, text });
    setBusy(false);
    if (!r.ok) return setError("Не удалось сохранить отзыв.");
    router.refresh();
  }

  return (
    <form
      className="flex flex-col gap-3 rounded-2xl bg-paper p-4"
      data-testid="review-form"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <HydrationGate>
        <h2 className="font-semibold text-navy">Как прошло?</h2>
        <div role="radiogroup" aria-label="Оценка" className="flex gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} из 5`} onClick={() => setRating(n)} className={`btn w-11 rounded-full text-xl ${n <= rating ? "text-gold" : "text-ink/70"}`}>
              ★
            </button>
          ))}
        </div>
        <Field label="Отзыв">
          <Textarea rows={3} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} />
        </Field>
        {error && <Notice kind="error">{error}</Notice>}
        <Button type="submit" disabled={busy} className="self-start">
          Оставить отзыв
        </Button>
      </HydrationGate>
    </form>
  );
}
