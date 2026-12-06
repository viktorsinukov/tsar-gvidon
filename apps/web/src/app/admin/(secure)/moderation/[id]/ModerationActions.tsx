"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, Button, Field, Notice, Textarea } from "@/components/ui";

export function ModerationActions({ bathId, missing }: { bathId: string; missing: string[] }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function decide(decision: "approve" | "reject") {
    setError(null);
    if (decision === "reject" && note.trim().length < 5) return setError("Напишите причину отклонения (от 5 символов) — её увидит владелец.");
    setBusy(true);
    const r = await api<{ error?: string }>(`/api/admin/moderation/${bathId}`, "POST", decision === "approve" ? { decision } : { decision, note });
    setBusy(false);
    if (!r.ok) return setError(r.data.error === "incomplete" ? "Баня заполнена не полностью." : "Не удалось сохранить решение.");
    router.replace("/admin/moderation");
    router.refresh();
  }

  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-navy/10 p-5">
      <h2 className="text-lg font-semibold text-navy">Решение</h2>
      {missing.length > 0 && <Notice kind="warning">Не заполнено: {missing.join("; ")}</Notice>}
      <Field label="Причина отклонения (для владельца)">
        <Textarea rows={3} value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} />
      </Field>
      {error && (
        <Notice kind="error" testId="form-error">
          {error}
        </Notice>
      )}
      <div className="flex flex-wrap gap-3">
        <Button onClick={() => void decide("approve")} disabled={busy || missing.length > 0}>
          Опубликовать
        </Button>
        <Button variant="danger" onClick={() => void decide("reject")} disabled={busy}>
          Отклонить
        </Button>
      </div>
    </section>
  );
}
