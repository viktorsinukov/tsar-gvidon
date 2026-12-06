"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, Button, Field, Input, Notice } from "@/components/ui";

export function OwnerDecision({ orderId }: { orderId: string }) {
  const router = useRouter();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function act(kind: "confirm" | "reject") {
    setError(null);
    if (kind === "reject" && reason.trim().length < 3) return setError("Укажите причину — её увидит клиент.");
    setBusy(true);
    const r = await api<{ error?: string }>(`/api/orders/${orderId}/${kind}`, "POST", kind === "reject" ? { reason } : undefined);
    setBusy(false);
    if (!r.ok) return setError(r.data.error === "too_late" ? "Время на подтверждение вышло." : "Статус заявки уже изменился.");
    router.refresh();
  }

  return (
    <section className="flex flex-col gap-3 rounded-2xl border-2 border-amber-300 bg-amber-50 p-4">
      <div className="flex flex-wrap gap-3">
        <Button onClick={() => void act("confirm")} disabled={busy}>
          Принять
        </Button>
        <Button variant="danger" onClick={() => setRejecting(true)} disabled={busy}>
          Отклонить
        </Button>
      </div>
      {rejecting && (
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-64 flex-1">
            <Field label="Причина отказа">
              <Input value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
            </Field>
          </div>
          <Button variant="danger" onClick={() => void act("reject")} disabled={busy}>
            Отклонить заявку
          </Button>
        </div>
      )}
      {error && (
        <Notice kind="error" testId="form-error">
          {error}
        </Notice>
      )}
    </section>
  );
}
