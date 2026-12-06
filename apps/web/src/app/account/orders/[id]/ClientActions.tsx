"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, Button, Notice } from "@/components/ui";

/** Отмена с подтверждением на странице (без системных диалогов). */
export function ClientActions({ orderId, confirmed }: { orderId: string; confirmed: boolean }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function cancel() {
    setBusy(true);
    const r = await api<{ error?: string }>(`/api/orders/${orderId}/cancel`, "POST", { reason: "" });
    setBusy(false);
    if (!r.ok) return setError("Не удалось отменить.");
    router.refresh();
  }

  if (!asking) {
    return (
      <Button variant="danger" className="self-start" onClick={() => setAsking(true)}>
        Отменить заказ
      </Button>
    );
  }
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-red-200 p-4">
      <p className="text-sm">{confirmed ? "Удержание считается по шкале выше на момент отмены." : "Отмена до подтверждения — бесплатно."} Отменить заказ?</p>
      <div className="flex gap-3">
        <Button variant="danger" onClick={() => void cancel()} disabled={busy}>
          Да, отменить
        </Button>
        <Button variant="secondary" onClick={() => setAsking(false)}>
          Нет
        </Button>
      </div>
      {error && <Notice kind="error">{error}</Notice>}
    </div>
  );
}
