"use client";

import { useState } from "react";
import {
  BATH_TYPES,
  CHECKLIST,
  KIT_ITEMS,
  MAX_PHOTOS,
  MIN_PHOTOS,
  formatHHMM,
  parseHHMM,
  type BathTypeCode,
  type ChecklistGroup,
  type KitItemCode,
} from "@gvidon/shared";
import { api, Button, Field, Input, Notice, NumberInput, Select, StatusBadge, Textarea } from "@/components/ui";
import type { BathView } from "@/server/owner";

type StepKey = "basics" | "inside" | "kit" | "rules" | "delivery";
const STEPS: { key: StepKey; label: string }[] = [
  { key: "basics", label: "1. Основное, фото, цены" },
  { key: "inside", label: "2. Что внутри" },
  { key: "kit", label: "3. Комплект" },
  { key: "rules", label: "4. Правила" },
  { key: "delivery", label: "5. Доставка" },
];
const WEEKDAYS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];

export function BathWizard({ initial }: { initial: BathView }) {
  const [view, setView] = useState(initial);
  const [step, setStep] = useState<StepKey>("basics");
  const [msg, setMsg] = useState<{ kind: "success" | "error" | "warning"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(stepKey: StepKey, data: unknown) {
    setBusy(true);
    setMsg(null);
    const r = await api<{ bath?: BathView; warnings?: string[]; fields?: string[] }>(`/api/owner/baths/${view.id}`, "PATCH", { step: stepKey, data });
    setBusy(false);
    if (!r.ok || !r.data.bath) {
      setMsg({ kind: "error", text: r.data.fields?.length ? `Проверьте поля: ${r.data.fields.join(", ")}` : "Не удалось сохранить." });
      return false;
    }
    setView(r.data.bath);
    setMsg(r.data.warnings?.length ? { kind: "warning", text: r.data.warnings.join(". ") } : { kind: "success", text: "Сохранено" });
    return true;
  }

  async function reload() {
    const r = await api<BathView>(`/api/owner/baths/${view.id}`, "GET");
    if (r.ok) setView(r.data);
  }

  async function submit() {
    setBusy(true);
    setMsg(null);
    const r = await api<{ error?: string }>(`/api/owner/baths/${view.id}/submit`, "POST");
    setBusy(false);
    if (!r.ok) return setMsg({ kind: "error", text: r.data.error === "incomplete" ? "Заполните отмеченные пункты." : "Не удалось отправить." });
    await reload();
    setMsg({ kind: "success", text: "Отправлено на модерацию. Мы сообщим о решении." });
  }

  const canSubmit = view.status === "draft" || view.status === "rejected";

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="font-display text-3xl text-navy">{view.title}</h1>
        <StatusBadge status={view.status} />
      </div>
      {view.status === "rejected" && view.moderationNote && <Notice kind="error">Модератор: {view.moderationNote}</Notice>}
      {view.status === "published" && (
        <Notice>Цены, комплект, правила и доставку можно менять сразу. Изменение названия, типа или описания отправит баню на повторную модерацию.</Notice>
      )}

      <nav className="flex flex-wrap gap-2" aria-label="Шаги">
        {STEPS.map((s) => {
          const todo = view.missing.some((m) => m.step === s.key);
          return (
            <button
              key={s.key}
              type="button"
              aria-current={step === s.key ? "step" : undefined}
              onClick={() => {
                setStep(s.key);
                setMsg(null);
              }}
              className={`btn rounded-full border px-4 text-sm ${step === s.key ? "border-navy bg-navy text-paper" : "border-navy/20 bg-white text-navy"}`}
            >
              {s.label}
              {todo && <span className="ml-2 inline-block size-2 rounded-full bg-amber-500" aria-label="нужно заполнить" />}
            </button>
          );
        })}
      </nav>

      <section className="rounded-2xl border border-navy/10 bg-white p-5">
        {step === "basics" && <BasicsStep view={view} busy={busy} onSave={(d) => save("basics", d)} onPhotosChanged={reload} />}
        {step === "inside" && <InsideStep view={view} busy={busy} onSave={(d) => save("inside", d)} />}
        {step === "kit" && <KitStep view={view} busy={busy} onSave={(d) => save("kit", d)} />}
        {step === "rules" && <RulesStep view={view} busy={busy} onSave={(d) => save("rules", d)} />}
        {step === "delivery" && <DeliveryStep view={view} busy={busy} onSave={(d) => save("delivery", d)} />}
      </section>

      {msg && (
        <Notice kind={msg.kind} testId="wizard-message">
          {msg.text}
        </Notice>
      )}

      {canSubmit && (
        <section className="rounded-2xl bg-paper p-5">
          <h2 className="mb-3 text-lg font-semibold text-navy">Отправка на модерацию</h2>
          {view.missing.length > 0 ? (
            <ul className="mb-4 list-disc pl-5 text-sm text-ink/80" data-testid="missing-list">
              {view.missing.map((m) => (
                <li key={`${m.step}-${m.field}`}>{m.message}</li>
              ))}
            </ul>
          ) : (
            <p className="mb-4 text-sm text-emerald-800">Всё обязательное заполнено.</p>
          )}
          <Button onClick={() => void submit()} disabled={busy || view.missing.length > 0}>
            Отправить на модерацию
          </Button>
        </section>
      )}
    </div>
  );
}

type StepProps = { view: BathView; busy: boolean; onSave: (data: unknown) => Promise<boolean> };

function SaveButton({ busy }: { busy: boolean }) {
  return (
    <Button type="submit" disabled={busy} className="self-start">
      Сохранить
    </Button>
  );
}

function BasicsStep({ view, busy, onSave, onPhotosChanged }: StepProps & { onPhotosChanged: () => Promise<void> }) {
  const [title, setTitle] = useState(view.title);
  const [type, setType] = useState(view.type as BathTypeCode);
  const [description, setDescription] = useState(view.description);
  const [day1, setDay1] = useState(view.prices.day1);
  const [day2, setDay2] = useState(view.prices.day2);
  const [day3, setDay3] = useState(view.prices.day3plus);
  const [hourlyOn, setHourlyOn] = useState(view.hourly !== null);
  const [minHours, setMinHours] = useState(view.hourly?.minHours ?? 3);
  const [pkg, setPkg] = useState<number | null>(view.hourly?.packagePrice ?? null);
  const [extra, setExtra] = useState<number | null>(view.hourly?.extraHourPrice ?? null);
  const [reduced, setReduced] = useState<number | null>(view.hourly?.reducedHourPrice ?? null);

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        void onSave({
          title,
          type,
          description,
          prices: { day1: day1 ?? 0, day2: day2 ?? day1 ?? 0, day3plus: day3 ?? day2 ?? day1 ?? 0 },
          hourly: hourlyOn ? { minHours, packagePrice: pkg ?? 0, extraHourPrice: extra ?? 0, reducedHourPrice: reduced } : null,
        });
      }}
    >
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Название">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} required />
        </Field>
        <Field label="Тип">
          <Select value={type} onChange={(e) => setType(e.target.value as BathTypeCode)}>
            {Object.entries(BATH_TYPES).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Field label="Описание">
        <Textarea rows={4} value={description} maxLength={3000} onChange={(e) => setDescription(e.target.value)} />
      </Field>

      <Photos view={view} onChanged={onPhotosChanged} />

      <fieldset className="grid gap-4 md:grid-cols-3">
        <legend className="mb-2 font-semibold text-navy">Цена суток, ₽</legend>
        <Field label="Аренда на 1 сутки" hint="ориентир 10 000">
          <NumberInput value={day1} onChange={setDay1} required />
        </Field>
        <Field label="Аренда на 2 суток (за сутки)" hint="ориентир 9 000">
          <NumberInput value={day2} onChange={setDay2} />
        </Field>
        <Field label="Аренда от 3 суток (за сутки)" hint="ориентир 7 000">
          <NumberInput value={day3} onChange={setDay3} />
        </Field>
      </fieldset>

      <fieldset className="flex flex-col gap-4">
        <label className="flex items-center gap-3">
          <input type="checkbox" checked={hourlyOn} onChange={(e) => setHourlyOn(e.target.checked)} className="size-5" />
          <span className="font-semibold text-navy">Почасовая аренда</span>
        </label>
        {hourlyOn && (
          <div className="grid gap-4 md:grid-cols-4">
            <Field label="Минимальный заказ, ч">
              <Select value={minHours} onChange={(e) => setMinHours(Number(e.target.value))}>
                {[1, 2, 3, 4, 5, 6].map((h) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Цена пакета, ₽">
              <NumberInput value={pkg} onChange={setPkg} />
            </Field>
            <Field label="Доп. час, ₽">
              <NumberInput value={extra} onChange={setExtra} />
            </Field>
            <Field label="Час с 5-го по 12-й, ₽" hint="пусто — без снижения">
              <NumberInput value={reduced} onChange={setReduced} />
            </Field>
            <p className="text-xs text-ink/60 md:col-span-4">Свыше 12 часов — по цене суток. Почасовой заказ никогда не стоит дороже суток.</p>
          </div>
        )}
      </fieldset>
      <SaveButton busy={busy} />
    </form>
  );
}

function Photos({ view, onChanged }: { view: BathView; onChanged: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    setError(null);
    for (const file of Array.from(files)) {
      const fd = new FormData();
      fd.set("kind", "bath_photo");
      fd.set("bathId", view.id);
      fd.set("file", file);
      const r = await fetch("/api/media", { method: "POST", body: fd });
      if (!r.ok) {
        const code = ((await r.json().catch(() => ({}))) as { error?: string }).error;
        setError(
          code === "too_large" ? `«${file.name}» больше 10 МБ` : code === "unsupported_type" ? `«${file.name}» — не JPEG, PNG или WebP` : code === "forbidden" ? `Не больше ${MAX_PHOTOS} фото` : `Не удалось загрузить «${file.name}»`,
        );
        break;
      }
    }
    setBusy(false);
    await onChanged();
  }

  async function remove(id: string) {
    const r = await api(`/api/media/${id}`, "DELETE");
    if (!r.ok) setError(r.status === 409 ? `У опубликованной бани должно остаться не меньше ${MIN_PHOTOS} фото` : "Не удалось удалить");
    await onChanged();
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="font-semibold text-navy">
        Фото <span className="font-normal text-ink/60">({view.photos.length} из минимум {MIN_PHOTOS}, до {MAX_PHOTOS})</span>
      </p>
      <div className="flex flex-wrap gap-3" data-testid="photos">
        {view.photos.map((p) => (
          <div key={p.id} className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element -- закрытые файлы отдаются API с проверкой прав */}
            <img src={p.url} alt="Фото бани" className="h-24 w-32 rounded-lg object-cover" />
            <button type="button" onClick={() => void remove(p.id)} className="absolute right-1 top-1 rounded-full bg-white/90 px-2 text-xs text-red-800" aria-label="Удалить фото">
              ✕
            </button>
          </div>
        ))}
      </div>
      <label className="btn inline-flex w-fit cursor-pointer items-center rounded-full border border-navy/30 px-5 text-navy">
        {busy ? "Загрузка…" : "+ Добавить фото"}
        <input type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" disabled={busy} onChange={(e) => void upload(e.target.files)} aria-label="Добавить фото" />
      </label>
      {error && <Notice kind="error">{error}</Notice>}
    </div>
  );
}

function InsideStep({ view, busy, onSave }: StepProps) {
  const [year, setYear] = useState(view.year);
  const [capacity, setCapacity] = useState(view.capacity);
  const [sizeText, setSizeText] = useState(view.sizeText);
  const [material, setMaterial] = useState(view.material);
  const [weightKg, setWeightKg] = useState(view.weightKg);
  const [checklist, setChecklist] = useState<Record<string, Record<string, string>>>(view.checklist as Record<string, Record<string, string>>);

  const toggle = (group: string, item: string) =>
    setChecklist((c) => {
      const cur = { ...(c[group] ?? {}) };
      if (item in cur) delete cur[item];
      else cur[item] = "";
      return { ...c, [group]: cur };
    });
  const setVal = (group: string, item: string, v: string) => setChecklist((c) => ({ ...c, [group]: { ...(c[group] ?? {}), [item]: v } }));

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        void onSave({ year: year ?? 0, capacity: capacity ?? 0, sizeText, material, weightKg, checklist });
      }}
    >
      <div className="grid gap-4 md:grid-cols-5">
        <Field label="Год выпуска">
          <NumberInput value={year} onChange={setYear} required />
        </Field>
        <Field label="Вместимость, чел.">
          <NumberInput value={capacity} onChange={setCapacity} required />
        </Field>
        <Field label="Размер">
          <Input value={sizeText} onChange={(e) => setSizeText(e.target.value)} maxLength={60} placeholder="4 × 2,2 м" />
        </Field>
        <Field label="Материал">
          <Input value={material} onChange={(e) => setMaterial(e.target.value)} maxLength={60} placeholder="кедр" />
        </Field>
        <Field label="Масса с прицепом, кг">
          <NumberInput value={weightKg} onChange={setWeightKg} />
        </Field>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        {(Object.entries(CHECKLIST) as [ChecklistGroup, (typeof CHECKLIST)[ChecklistGroup]][]).map(([g, def]) => (
          <fieldset key={g} className="rounded-xl bg-paper p-3">
            <legend className="px-1 text-sm font-semibold text-navy">{def.title}</legend>
            {Object.entries(def.items).map(([k, label]) => (
              <div key={k} className="flex items-center gap-2 py-1 text-sm">
                <label className="flex flex-1 items-center gap-2">
                  <input type="checkbox" checked={k in (checklist[g] ?? {})} onChange={() => toggle(g, k)} className="size-4" />
                  {label}
                </label>
                {k in (checklist[g] ?? {}) && (
                  <input value={checklist[g]?.[k] ?? ""} onChange={(e) => setVal(g, k, e.target.value)} maxLength={60} placeholder="уточнение" aria-label={`${label}: уточнение`} className="h-8 w-28 rounded-lg border border-navy/20 px-2 text-xs" />
                )}
              </div>
            ))}
          </fieldset>
        ))}
      </div>
      <SaveButton busy={busy} />
    </form>
  );
}

function KitStep({ view, busy, onSave }: StepProps) {
  const [rows, setRows] = useState<Record<string, { qty: string; note: string }>>(Object.fromEntries(view.kit.map((k) => [k.item, { qty: k.qty, note: k.note }])));
  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        void onSave({ kit: Object.entries(rows).filter(([, r]) => r.qty.trim()).map(([item, r]) => ({ item, qty: r.qty.trim(), note: r.note.trim() })) });
      }}
    >
      <p className="text-sm text-ink/70">Что входит в аренду бесплатно. Платные допы — в разделе «Допы».</p>
      <div className="grid gap-3 md:grid-cols-3">
        {(Object.entries(KIT_ITEMS) as [KitItemCode, string][]).map(([k, label]) => (
          <div key={k} className="flex flex-col gap-1">
            <Field label={`${label}: сколько`}>
              <Input value={rows[k]?.qty ?? ""} onChange={(e) => setRows((r) => ({ ...r, [k]: { qty: e.target.value, note: r[k]?.note ?? "" } }))} maxLength={20} placeholder="2 шт" />
            </Field>
            <Input value={rows[k]?.note ?? ""} onChange={(e) => setRows((r) => ({ ...r, [k]: { qty: r[k]?.qty ?? "", note: e.target.value } }))} maxLength={80} placeholder="какой / уточнение" aria-label={`${label}: уточнение`} />
          </div>
        ))}
      </div>
      <SaveButton busy={busy} />
    </form>
  );
}

function RulesStep({ view, busy, onSave }: StepProps) {
  const [deposit, setDeposit] = useState(view.deposit);
  const [cleaningFee, setCleaningFee] = useState(view.cleaningFee);
  const [rules, setRules] = useState(view.rules);
  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        void onSave({ deposit: deposit ?? 0, cleaningFee: cleaningFee ?? 0, rules });
      }}
    >
      <div className="rounded-xl bg-paper p-4 text-sm">
        <p className="mb-1 font-semibold text-navy">Правило отмены — единое для всех бань</p>
        <p>Больше 12 ч до доставки — без удержания. От 3 до 12 ч — удерживается 15 % (половина вам). Меньше 3 ч — 30 % (половина вам).</p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Залог, ₽" hint="блокируется на карте клиента и возвращается после сдачи">
          <NumberInput value={deposit} onChange={setDeposit} />
        </Field>
        <Field label="Сумма за уборку, ₽" hint="если клиент вернёт баню неубранной">
          <NumberInput value={cleaningFee} onChange={setCleaningFee} />
        </Field>
      </div>
      <Field label="Правила бани">
        <Textarea rows={5} value={rules} maxLength={3000} onChange={(e) => setRules(e.target.value)} placeholder="Не курить внутри, не лить воду на печь сверху…" />
      </Field>
      <p className="text-xs text-ink/60">Видеоинструкция (9:16, 1–5 мин) появится на следующем этапе.</p>
      <SaveButton busy={busy} />
    </form>
  );
}

function DeliveryStep({ view, busy, onSave }: StepProps) {
  const d = view.delivery;
  const [selfPickup, setSelfPickup] = useState(d.selfPickup);
  const [address, setAddress] = useState(d.baseAddress);
  const [lat, setLat] = useState(d.lat?.toString() ?? "");
  const [lng, setLng] = useState(d.lng?.toString() ?? "");
  const [radius, setRadius] = useState(d.radiusKm);
  const [freeKm, setFreeKm] = useState<number | null>(d.tariff.freeKm);
  const [perKm, setPerKm] = useState<number | null>(d.tariff.pricePerKm);
  const [baseFee, setBaseFee] = useState<number | null>(d.tariff.baseFee);
  const [night, setNight] = useState<number | null>(d.tariff.nightSurcharge);
  const [windows, setWindows] = useState(
    WEEKDAYS.map((_, i) => {
      const w = d.windows.find((x) => x.weekday === i + 1);
      return { on: Boolean(w) || d.windows.length === 0, from: formatHHMM(w?.from ?? 540), to: formatHHMM(w?.to ?? 1260) };
    }),
  );
  const [err, setErr] = useState<string | null>(null);

  function submit() {
    setErr(null);
    const la = lat.trim() === "" ? null : Number(lat.replace(",", "."));
    const lo = lng.trim() === "" ? null : Number(lng.replace(",", "."));
    if ((la === null) !== (lo === null) || (la !== null && (Number.isNaN(la) || Number.isNaN(lo as number)))) {
      return setErr("Укажите обе координаты точки стоянки числами, например 55.7522 и 37.6156.");
    }
    const ws = windows
      .map((w, i) => ({ weekday: i + 1, from: parseHHMM(w.from), to: parseHHMM(w.to), on: w.on }))
      .filter((w) => w.on);
    if (ws.some((w) => w.from === null || w.to === null || (w.from as number) >= (w.to as number))) return setErr("Проверьте время окон: формат ЧЧ:ММ, «с» раньше «до».");
    void onSave({
      selfPickup,
      baseAddress: address,
      lat: la,
      lng: lo,
      radiusKm: radius,
      tariff: { baseFee: baseFee ?? 0, freeKm: freeKm ?? 0, pricePerKm: perKm ?? 0, nightSurcharge: night ?? 0 },
      windows: ws.map(({ weekday, from, to }) => ({ weekday, from, to })),
    });
  }

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <label className="flex items-center gap-3">
        <input type="checkbox" checked={selfPickup} onChange={(e) => setSelfPickup(e.target.checked)} className="size-5" />
        <span>Возможен самовывоз</span>
      </label>
      <fieldset className="grid gap-4 md:grid-cols-4">
        <legend className="mb-2 font-semibold text-navy">Стоянка и зона доставки</legend>
        <div className="md:col-span-4">
          <Field label="Адрес стоянки">
            <Input value={address} onChange={(e) => setAddress(e.target.value)} maxLength={300} placeholder="Московская обл., Истра, ул. Лесная, 12" />
          </Field>
        </div>
        <Field label="Широта" hint="например 55.9167">
          <Input value={lat} onChange={(e) => setLat(e.target.value)} inputMode="decimal" />
        </Field>
        <Field label="Долгота" hint="например 36.8600">
          <Input value={lng} onChange={(e) => setLng(e.target.value)} inputMode="decimal" />
        </Field>
        <Field label="Радиус доставки, км">
          <NumberInput value={radius} onChange={setRadius} />
        </Field>
        <p className="self-end text-xs text-ink/60">Выбор точки и рисование зоны на карте подключим вместе с Яндекс Картами.</p>
      </fieldset>
      <fieldset className="grid gap-4 md:grid-cols-4">
        <legend className="mb-2 font-semibold text-navy">Тариф доставки (за каждое плечо: доставка и забор)</legend>
        <Field label="Бесплатно, км">
          <NumberInput value={freeKm} onChange={setFreeKm} />
        </Field>
        <Field label="Цена км, ₽">
          <NumberInput value={perKm} onChange={setPerKm} />
        </Field>
        <Field label="Подача, ₽">
          <NumberInput value={baseFee} onChange={setBaseFee} />
        </Field>
        <Field label="Ночная надбавка, ₽" hint="вне окон доставки">
          <NumberInput value={night} onChange={setNight} />
        </Field>
      </fieldset>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 font-semibold text-navy">Окна доставки и забора</legend>
        {windows.map((w, i) => (
          <div key={i} className="flex flex-wrap items-center gap-3 text-sm">
            <label className="flex w-16 items-center gap-2">
              <input
                type="checkbox"
                checked={w.on}
                onChange={(e) => setWindows((ws) => ws.map((x, j) => (j === i ? { ...x, on: e.target.checked } : x)))}
                className="size-4"
              />
              {WEEKDAYS[i]}
            </label>
            <input aria-label={`${WEEKDAYS[i]} с`} value={w.from} onChange={(e) => setWindows((ws) => ws.map((x, j) => (j === i ? { ...x, from: e.target.value } : x)))} className="btn w-24 rounded-lg border border-navy/20 px-2" disabled={!w.on} />
            —
            <input aria-label={`${WEEKDAYS[i]} до`} value={w.to} onChange={(e) => setWindows((ws) => ws.map((x, j) => (j === i ? { ...x, to: e.target.value } : x)))} className="btn w-24 rounded-lg border border-navy/20 px-2" disabled={!w.on} />
          </div>
        ))}
      </fieldset>
      {err && <Notice kind="error">{err}</Notice>}
      <SaveButton busy={busy} />
    </form>
  );
}
