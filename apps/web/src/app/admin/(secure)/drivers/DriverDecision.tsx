"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, Button, Input, Notice } from "@/components/ui";

const MISSING: Record<string, string> = {
  license_front: "права (лицо)",
  license_back: "права (оборот)",
  selfie_license: "селфи с правами",
  self_employed: "справка самозанятого/ИП",
  sts_front: "СТС (лицо)",
  sts_back: "СТС (оборот)",
  osago_until: "действующий срок ОСАГО",
};

export function DriverDecision({ url, approveLabel, testId, block = false }: { url: string; approveLabel: string; testId: string; block?: boolean }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function decide(decision: "approve" | "reject" | "block") {
    setError(null);
    if (decision !== "approve" && note.trim().length < 5) return setError("Напишите причину (от 5 символов).");
    setBusy(true);
    const r = await api<{ error?: string; missing?: string[] }>(url, "POST", decision === "approve" ? { decision } : { decision, note });
    setBusy(false);
    if (!r.ok) return setError(r.data.error === "incomplete" ? `Не хватает: ${(r.data.missing ?? []).map((m) => MISSING[m] ?? m).join(", ")}.` : "Не удалось сохранить решение.");
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-2" data-testid={testId}>
      <div className="flex flex-wrap items-center gap-2">
        <Button disabled={busy} onClick={() => void decide("approve")}>
          {approveLabel}
        </Button>
        <div className="min-w-56 flex-1">
          <Input placeholder="Причина возврата" aria-label="Причина возврата" value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} />
        </div>
        <Button variant="secondary" disabled={busy} onClick={() => void decide("reject")}>
          Вернуть
        </Button>
        {block && (
          <Button variant="danger" disabled={busy} onClick={() => void decide("block")}>
            Заблокировать
          </Button>
        )}
      </div>
      {error && (
        <Notice kind="error" testId="form-error">
          {error}
        </Notice>
      )}
    </div>
  );
}
