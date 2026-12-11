"use client";

import { HydrationGate } from "@/components/HydrationGate";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

type Step = "phone" | "code";

const ERRORS: Record<string, string> = {
  invalid_phone: "Проверьте номер: нужен российский мобильный.",
  rate_limited: "Слишком много запросов. Попробуйте позже.",
  invalid_code: "Неверный код.",
  expired: "Код устарел. Запросите новый.",
  too_many_attempts: "Слишком много попыток. Запросите новый код.",
  consent_required: "Чтобы зарегистрироваться, дайте согласие на обработку персональных данных.",
  terms_required: "Чтобы зарегистрироваться, примите условия сервиса.",
  validation_failed: "Проверьте введённые данные.",
};

async function post(url: string, body: unknown) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string; retryAfterSeconds?: number };
  return { ok: res.ok, data };
}

export function LoginForm({ next = "/account" }: { next?: string }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>("phone");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [terms, setTerms] = useState(false);
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  async function sendCode() {
    setBusy(true);
    setError(null);
    const { ok, data } = await post("/api/auth/request-code", { phone });
    setBusy(false);
    if (data.retryAfterSeconds) setCooldown(data.retryAfterSeconds);
    if (!ok) return setError(ERRORS[data.error ?? ""] ?? "Не удалось отправить код.");
    setStep("code");
  }

  async function verify() {
    setBusy(true);
    setError(null);
    const { ok, data } = await post("/api/auth/verify", { phone, code, terms, consent });
    setBusy(false);
    if (!ok) return setError(ERRORS[data.error ?? ""] ?? "Не удалось войти.");
    router.replace(next);
    router.refresh();
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void (step === "phone" ? sendCode() : verify());
      }}
    >
      <HydrationGate>
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Телефон</span>
          <input
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="+7 900 000-00-00"
            required
            maxLength={32}
            value={phone}
            disabled={step === "code"}
            onChange={(e) => setPhone(e.target.value)}
            className="btn rounded-xl border border-navy/20 bg-white px-4 text-lg"
          />
        </label>

        {step === "code" && (
          <>
            <label className="flex flex-col gap-1">
              <span className="text-sm font-medium">Код из SMS</span>
              <input
                name="code"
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
            <p className="text-sm text-ink/70">При первом входе:</p>
            <label className="flex items-start gap-3 text-sm">
              <input name="terms" type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} className="mt-1 size-5" />
              <span>
                Принимаю{" "}
                <a href="/legal/terms" target="_blank" className="underline">
                  условия сервиса
                </a>
              </span>
            </label>
            <label className="flex items-start gap-3 text-sm">
              <input name="consent" type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1 size-5" />
              <span>
                Даю{" "}
                <a href="/legal/consent" target="_blank" className="underline">
                  согласие на обработку персональных данных
                </a>
              </span>
            </label>
          </>
        )}

        {error && (
          <p role="alert" data-testid="form-error" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
            {error}
          </p>
        )}

        <button type="submit" disabled={busy} className="btn rounded-full bg-navy px-6 font-semibold text-paper disabled:opacity-60">
          {step === "phone" ? "Получить код" : "Войти"}
        </button>

        {step === "code" && (
          <div className="flex justify-between text-sm">
            <button type="button" className="btn text-navy underline" onClick={() => { setStep("phone"); setCode(""); }}>
              Изменить номер
            </button>
            <button type="button" className="btn text-navy underline disabled:no-underline disabled:opacity-60" disabled={cooldown > 0 || busy} onClick={() => void sendCode()}>
              {cooldown > 0 ? `Повторно через ${cooldown} с` : "Отправить код ещё раз"}
            </button>
          </div>
        )}
      </HydrationGate>
    </form>
  );
}
