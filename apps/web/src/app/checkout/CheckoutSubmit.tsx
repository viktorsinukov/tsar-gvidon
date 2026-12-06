"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, Button, Field, Notice, Textarea } from "@/components/ui";

const ERRORS: Record<string, string> = {
  dates_taken: "Эти даты только что заняли. Выберите другое время.",
  lead_time: "Доставка — не раньше чем через 3 часа.",
  out_of_zone: "Адрес вне зоны доставки этой бани.",
  own_bath: "Это ваша баня.",
  too_many_pending: "У вас уже 5 заявок ждут подтверждения.",
  outside_windows: "Владелец не возит в это время.",
};

export function CheckoutSubmit({ payload }: { payload: Record<string, unknown> }) {
  const router = useRouter();
  const [comment, setComment] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    setError(null);
    const r = await api<{ id?: string; error?: string }>("/api/orders", "POST", { ...payload, comment });
    setBusy(false);
    if (!r.ok || !r.data.id) return setError(ERRORS[r.data.error ?? ""] ?? "Не удалось отправить заявку.");
    router.replace(`/account/orders/${r.data.id}`);
  }

  return (
    <div className="flex flex-col gap-4">
      <Field label="Пожелания владельцу">
        <Textarea rows={3} maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Подъезд со стороны леса, нужна розетка 220 В рядом…" />
      </Field>
      {error && (
        <Notice kind="error" testId="form-error">
          {error}
        </Notice>
      )}
      <Button onClick={() => void submit()} disabled={busy}>
        Отправить заявку
      </Button>
      <p className="text-xs text-ink/60">
        Владелец подтвердит заявку в течение 10 минут. До подтверждения отмена бесплатна. Отправляя заявку, вы принимаете{" "}
        <a href="/legal/offer-client" target="_blank" className="underline">
          оферту для клиентов
        </a>
        .
      </p>
    </div>
  );
}
