"use client";

import { useState } from "react";
import { api, Button, Field, Input, Notice } from "@/components/ui";

const BLOCKER: Record<string, string> = {
  active_orders: "есть незавершённые заказы — завершите или отмените их",
  active_trips: "есть взятые рейсы — выполните или откажитесь от них",
  unpaid_balance: "есть невыплаченные деньги — дождитесь выплаты",
};

const blockedText = (b: string[] | undefined) => `Удалить пока нельзя: ${(b ?? []).map((x) => BLOCKER[x] ?? x).join("; ")}.`;

/** Удаление аккаунта из профиля: подтверждение кодом из SMS на свой номер. */
export function DeleteAccount() {
  const [stage, setStage] = useState<"idle" | "code">("idle");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function sendCode() {
    setBusy(true);
    setError(null);
    const r = await api<{ error?: string; blockers?: string[]; retryAfterSeconds?: number }>("/api/me/delete/code", "POST");
    setBusy(false);
    if (!r.ok) {
      if (r.data.error === "blocked") return setError(blockedText(r.data.blockers));
      return setError(r.data.error === "rate_limited" ? `Код недавно отправлялся — повторите через ${r.data.retryAfterSeconds ?? 60} с.` : "Не удалось отправить код.");
    }
    setStage("code");
  }

  async function confirm() {
    setBusy(true);
    setError(null);
    const r = await api<{ error?: string; blockers?: string[] }>("/api/me/delete", "POST", { code });
    setBusy(false);
    if (!r.ok) {
      if (r.data.error === "blocked") return setError(blockedText(r.data.blockers));
      return setError(r.data.error === "invalid_code" ? "Неверный код." : "Код устарел — запросите новый.");
    }
    window.location.assign("/?deleted=1");
  }

  return (
    <section className="mt-10 flex flex-col gap-3 border-t border-navy/10 pt-6" data-testid="delete-account">
      <h2 className="text-lg font-semibold text-navy">Удалить аккаунт</h2>
      <p className="text-sm text-ink/70">
        Удалим телефон, имя, документы, фото и бонусы; бани снимем с публикации. Заказы и начисления останутся в обезличенном виде — их требует бухгалтерский учёт. Отменить удаление нельзя.
      </p>
      {stage === "idle" ? (
        <Button variant="secondary" className="self-start" disabled={busy} onClick={() => void sendCode()}>
          Удалить аккаунт
        </Button>
      ) : (
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Код из SMS для удаления">
            <Input value={code} inputMode="numeric" maxLength={6} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
          </Field>
          <Button variant="danger" disabled={busy || code.length !== 6} onClick={() => void confirm()}>
            Удалить навсегда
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
