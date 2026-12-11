"use client";

import { HydrationGate } from "@/components/HydrationGate";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CITIES, innMatchesLegalForm } from "@gvidon/shared";
import { api, Button, Field, Input, Notice, NumberInput, Select } from "@/components/ui";

export function DriverOnboardForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [legalForm, setLegalForm] = useState<"self_employed" | "sole_proprietor">("self_employed");
  const [inn, setInn] = useState("");
  const [city, setCity] = useState("");
  const [radiusKm, setRadius] = useState<number | null>(50);
  const [experienceYears, setExp] = useState<number | null>(null);
  const [hasBE, setBE] = useState(false);
  const [rules, setRules] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError(null);
    if (!innMatchesLegalForm(inn, legalForm)) return setError("Проверьте ИНН — 12 цифр.");
    if (!rules) return setError("Нужно принять правила для водителей.");
    if (radiusKm === null || experienceYears === null) return setError("Заполните радиус и стаж.");
    setBusy(true);
    const r = await api<{ error?: string }>("/api/driver/onboard", "POST", { name, legalForm, inn, city, radiusKm, hasBE, experienceYears, rules: true });
    setBusy(false);
    if (!r.ok) {
      const msg: Record<string, string> = { unknown_city: "Не нашли такой город — выберите из подсказок.", already_driver: "Вы уже водитель.", invalid_inn: "ИНН не проходит проверку." };
      return setError(msg[r.data.error ?? ""] ?? "Не удалось сохранить. Проверьте данные.");
    }
    router.replace("/driver/profile");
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
        <Field label="Имя">
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} required />
        </Field>
        <Field label="Статус">
          <Select value={legalForm} onChange={(e) => setLegalForm(e.target.value as "self_employed" | "sole_proprietor")}>
            <option value="self_employed">Самозанятый</option>
            <option value="sole_proprietor">ИП</option>
          </Select>
        </Field>
        <Field label="ИНН" hint="12 цифр">
          <Input value={inn} inputMode="numeric" maxLength={12} onChange={(e) => setInn(e.target.value.replace(/\D/g, ""))} required />
        </Field>
        <Field label="Город базы" hint="Откуда обычно выезжаете">
          <Input value={city} onChange={(e) => setCity(e.target.value)} list="driver-cities" maxLength={80} required />
        </Field>
        <CityList />
        <Field label="Радиус работы, км" hint="От 5 до 500">
          <NumberInput value={radiusKm} onChange={setRadius} min={5} max={500} required />
        </Field>
        <Field label="Стаж вождения, лет">
          <NumberInput value={experienceYears} onChange={setExp} min={0} max={70} required />
        </Field>
        <label className="flex items-center gap-3 text-sm">
          <input type="checkbox" checked={hasBE} onChange={(e) => setBE(e.target.checked)} className="size-5" />
          Есть категория BE (прицеп тяжелее 750 кг)
        </label>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" checked={rules} onChange={(e) => setRules(e.target.checked)} className="mt-1 size-5" />
          <span>
            Принимаю{" "}
            <a href="/legal/rules-driver" target="_blank" className="underline">
              правила для водителей
            </a>{" "}
            и согласен на проверку документов.
          </span>
        </label>
        {error && (
          <Notice kind="error" testId="form-error">
            {error}
          </Notice>
        )}
        <Button type="submit" disabled={busy}>
          Стать водителем
        </Button>
      </HydrationGate>
    </form>
  );
}

function CityList() {
  return (
    <datalist id="driver-cities">
      {CITIES.map((c) => (
        <option key={`${c.name}-${c.region}`} value={c.name} />
      ))}
    </datalist>
  );
}
