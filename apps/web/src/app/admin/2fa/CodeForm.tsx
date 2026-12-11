"use client";

import { HydrationGate } from "@/components/HydrationGate";
import { useRouter } from "next/navigation";
import { useState } from "react";

const ERRORS: Record<string, string> = {
  invalid_code: "Неверный код. Проверьте время на телефоне и попробуйте следующий код.",
  too_many_attempts: "Слишком много неверных кодов. Подождите 15 минут.",
  not_ready: "Второй фактор не настроен. Обновите страницу.",
  validation_failed: "Введите 6 цифр.",
};

export function CodeForm({ endpoint, submitLabel }: { endpoint: string; submitLabel: string }) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    setError(null);
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code }),
    });
    setBusy(false);
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      setError(ERRORS[data.error ?? ""] ?? "Не удалось проверить код.");
      setCode("");
      return;
    }
    router.replace("/admin");
    router.refresh();
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <HydrationGate>
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Код из приложения</span>
          <input
            name="totp"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="\d{6}"
            maxLength={6}
            required
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            className="btn rounded-xl border border-navy/20 bg-white px-4 text-lg tracking-[0.4em]"
          />
        </label>
        {error && (
          <p role="alert" data-testid="form-error" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy} className="btn rounded-full bg-navy px-6 font-semibold text-paper disabled:opacity-60">
          {submitLabel}
        </button>
      </HydrationGate>
    </form>
  );
}
