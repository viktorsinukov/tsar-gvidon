"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { LEGAL_FORMS, innMatchesLegalForm, type LegalFormCode } from "@gvidon/shared";
import { HydrationGate } from "@/components/HydrationGate";
import { api, Button, Field, Input, Notice, Select } from "@/components/ui";

export function OnboardForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [legalForm, setLegalForm] = useState<LegalFormCode>("self_employed");
  const [inn, setInn] = useState("");
  const [offer, setOffer] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const innOk = inn.length === 0 || innMatchesLegalForm(inn, legalForm);

  async function submit() {
    setError(null);
    if (!innMatchesLegalForm(inn, legalForm)) return setError("Проверьте ИНН: для ООО — 10 цифр, для остальных — 12.");
    if (!offer) return setError("Нужно принять оферту.");
    setBusy(true);
    const r = await api<{ error?: string }>("/api/owner/onboard", "POST", { name, legalForm, inn, offer: true });
    setBusy(false);
    if (!r.ok) return setError(r.data.error === "already_partner" ? "Вы уже подключены." : "Не удалось сохранить. Проверьте данные.");
    router.replace("/owner");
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
        <Field label="Имя или название">
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} required />
        </Field>
        <Field label="Правовой статус">
          <Select value={legalForm} onChange={(e) => setLegalForm(e.target.value as LegalFormCode)}>
            {Object.entries(LEGAL_FORMS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="ИНН" hint={legalForm === "llc" ? "10 цифр" : "12 цифр"}>
          <Input value={inn} inputMode="numeric" maxLength={12} onChange={(e) => setInn(e.target.value.replace(/\D/g, ""))} aria-invalid={!innOk} required />
        </Field>
        {!innOk && inn.length >= 10 && <Notice kind="warning">ИНН не проходит проверку контрольных цифр.</Notice>}
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" checked={offer} onChange={(e) => setOffer(e.target.checked)} className="mt-1 size-5" />
          <span>
            Принимаю{" "}
            <a href="/legal/offer-owner" target="_blank" className="underline">
              оферту для владельцев бань
            </a>{" "}
            и даю согласие на проверку данных.
          </span>
        </label>
        {error && (
          <Notice kind="error" testId="form-error">
            {error}
          </Notice>
        )}
        <Button type="submit" disabled={busy}>
          Подключиться
        </Button>
      </HydrationGate>
    </form>
  );
}
