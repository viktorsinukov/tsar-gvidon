"use client";

/* eslint-disable @next/next/no-img-element -- закрытые файлы отдаются API с проверкой прав */
import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import { BATH_TYPES, CHECKLIST, EXTRA_CATALOG, EXTRA_CATEGORIES, KIT_ITEMS, MAX_PHOTOS, MIN_PHOTOS, formatHHMM, type BathTypeCode, type ChecklistGroup, type City, type ExtraCategory } from "@gvidon/shared";
import { api, STATUS_LABELS } from "@/components/ui";
import type { BathView } from "@/server/owner";
import { OsmMap } from "@/components/map/OsmMap";

type Step = 1 | 2 | 3 | 4;
const STEPS: { n: Step; label: string }[] = [
  { n: 1, label: "Основное и фото" },
  { n: 2, label: "Что внутри" },
  { n: 3, label: "Комплект и допы" },
  { n: 4, label: "Правила и видео" },
];
const STEP_OF = { basics: 1, delivery: 1, inside: 2, kit: 3, rules: 4 } as const;
const CHAPTERS = [
  ["stove", "Как растопить печь и сколько ждать"],
  ["water", "Вода: бак, слив, трап"],
  ["light", "Свет и электричество"],
  ["tub", "Купель или чан"],
  ["safety", "Безопасность: дверь, угли, дети"],
  ["cleanup", "Как сдать баню чистой"],
] as const;
const GIFTS = [
  ["discount10", "Скидка 10 % на следующий заказ"],
  ["brooms", "Веники в подарок"],
  ["", "Без подарка"],
] as const;

const rubS = (n: number | null | undefined) => (n || n === 0 ? `${n.toLocaleString("ru-RU")} ₽` : "—");
const lbl: CSSProperties = { display: "flex", flexDirection: "column", gap: "4px", font: "800 11px var(--font-manrope)", letterSpacing: ".12em", color: "#5a4a3c" };
const inp: CSSProperties = { height: "44px", boxSizing: "border-box", padding: "0 12px", borderRadius: "12px", border: "1.5px solid #e6e0d6", background: "#ffffff", font: "600 16px var(--font-manrope)", color: "#15263b", letterSpacing: 0, width: "100%" };
const stepBtn: CSSProperties = { width: "32px", height: "32px", flex: "none", borderRadius: "8px", border: "1.5px solid #e6e0d6", background: "#ffffff", font: "800 16px var(--font-manrope)", color: "#15263b", cursor: "pointer" };
const valBox: CSSProperties = { minWidth: "76px", height: "34px", display: "inline-flex", alignItems: "center", justifyContent: "center", borderRadius: "8px", border: "1.5px solid #15263b", font: "800 14px var(--font-manrope)" };

function Card({ title, children, aside, style }: { title: string; children: ReactNode; aside?: ReactNode; style?: CSSProperties }) {
  return (
    <section className="card" style={style} aria-label={title}>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "baseline", gap: "8px" }}>
        <h2 style={{ fontSize: "20px" }}>{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

function Switch({ on, label, onChange, note }: { on: boolean; label: string; onChange: (v: boolean) => void; note?: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} data-testid="wizard-switch" onClick={() => onChange(!on)} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", width: "100%", padding: "12px 14px", borderRadius: "12px", border: `1.5px solid ${on ? "#3e6a4a" : "#e6e0d6"}`, background: on ? "#e5f4e4" : "#ffffff", textAlign: "left", cursor: "pointer" }}>
      <span style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
        <strong style={{ font: "800 14px var(--font-manrope)", color: "#15263b" }}>{label}</strong>
        {note && <span style={{ font: "600 11px var(--font-manrope)", color: "#5a4a3c" }}>{note}</span>}
      </span>
      <span style={{ position: "relative", flex: "none", width: "40px", height: "22px", borderRadius: "11px", background: on ? "#3e6a4a" : "#6f6a64" }}>
        <span style={{ position: "absolute", top: "3px", left: on ? "21px" : "3px", width: "16px", height: "16px", borderRadius: "50%", background: "#ffffff" }} />
      </span>
    </button>
  );
}

function Stepper({ label, value, onChange, step, min = 0, max = 1_000_000, format = rubS }: { label: string; value: number; onChange: (v: number) => void; step: number; min?: number; max?: number; format?: (v: number) => string }) {
  return (
    <span style={{ display: "flex", alignItems: "center", gap: "6px" }}>
      <button type="button" aria-label={`${label}: меньше`} onClick={() => onChange(Math.max(min, value - step))} style={stepBtn}>
        −
      </button>
      <span style={valBox} aria-label={label}>
        {format(value)}
      </span>
      <button type="button" aria-label={`${label}: больше`} onClick={() => onChange(Math.min(max, value + step))} style={stepBtn}>
        +
      </button>
    </span>
  );
}

export interface WizardExtra {
  id: string;
  category: string;
  title: string;
  note: string | null;
  price: number;
  active: boolean;
}

/** Мастер новой бани по прототипам 6.1–6.4. Черновик сохраняется на каждом шаге. */
export function BathWizard({ initial, initialStep, extras, brand, showExtras, tubs }: { initial: BathView; initialStep: number; extras: WizardExtra[]; brand: { tariff: boolean; owned: string[] }; showExtras: boolean; tubs: string[] }) {
  const [view, setView] = useState(initial);
  const [step, setStep] = useState<Step>(initialStep as Step);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Шаг 1
  const [title, setTitle] = useState(view.title);
  const [type, setType] = useState(view.type as BathTypeCode);
  const [year, setYear] = useState(view.year ? String(view.year) : "");
  const [sizeText, setSizeText] = useState(view.sizeText);
  const [capacity, setCapacity] = useState(view.capacity ? String(view.capacity) : "");
  const [heat, setHeat] = useState(view.heatMinutes ? String(view.heatMinutes) : "");
  const [manufacturer, setManufacturer] = useState(view.manufacturer);
  const [weight, setWeight] = useState(view.weightKg ? String(view.weightKg) : "");
  const [description, setDescription] = useState(view.description);
  const [day1, setDay1] = useState(view.prices.day1 ? String(view.prices.day1) : "");
  const [day2, setDay2] = useState(view.prices.day2 ? String(view.prices.day2) : "");
  const [day3, setDay3] = useState(view.prices.day3plus ? String(view.prices.day3plus) : "");
  const [hourlyOn, setHourlyOn] = useState(view.hourly !== null);
  const [minHours, setMinHours] = useState(view.hourly?.minHours ?? 3);
  const [pkg, setPkg] = useState(view.hourly?.packagePrice ?? 2400);
  const [extra, setExtra] = useState(view.hourly?.extraHourPrice ?? 700);
  const [reduced, setReduced] = useState(view.hourly?.reducedHourPrice ?? 650);
  const win = (leg: "delivery" | "pickup", fallback: [number, number]) => {
    const w = view.delivery.windows.find((x) => x.leg === leg) ?? view.delivery.windows.find((x) => !x.leg);
    return w ? [w.from, w.to] : fallback;
  };
  const [dWin, setDWin] = useState(win("delivery", [600, 1200]));
  const [pWin, setPWin] = useState(win("pickup", [540, 1260]));
  const [night, setNight] = useState(view.delivery.tariff.nightSurcharge > 0);
  const [deposit, setDeposit] = useState(view.deposit !== null ? String(view.deposit) : "");
  const [selfPickup, setSelfPickup] = useState(view.delivery.selfPickup);
  const [baseAddr, setBaseAddr] = useState(view.delivery.baseAddress);
  const [basePt, setBasePt] = useState<{ lat: number; lng: number } | null>(view.delivery.lat !== null && view.delivery.lng !== null ? { lat: view.delivery.lat, lng: view.delivery.lng } : null);
  const [cities, setCities] = useState<City[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Шаг 2
  const [checklist, setChecklist] = useState<Record<string, Record<string, string>>>(view.checklist as Record<string, Record<string, string>>);

  // Шаг 3
  const [kit, setKit] = useState(() => {
    const rows: { item: string; label: string; on: boolean; qty: string; note: string; custom?: boolean }[] = Object.entries(KIT_ITEMS).map(([k, label]) => {
      const cur = view.kit.find((x) => x.item === k);
      return { item: k, label, on: Boolean(cur), qty: cur?.qty ?? "", note: cur?.note ?? "" };
    });
    for (const k of view.kit.filter((x) => !(x.item in KIT_ITEMS))) rows.push({ item: k.item, label: k.label, on: true, qty: k.qty, note: k.note });
    return rows;
  });
  const [cat, setCat] = useState(() =>
    EXTRA_CATALOG.map((c) => {
      const ex = extras.find((e) => e.category === c.category && e.title === c.title);
      return { ...c, on: ex?.active ?? false, price: ex ? ex.price : c.price, id: ex?.id ?? null };
    }),
  );
  const [allCat, setAllCat] = useState(false);
  const [svcOn, setSvcOn] = useState(showExtras);

  // Шаг 4
  const [cleanOn, setCleanOn] = useState((view.cleaningFee ?? 0) > 0);
  const [cleaning, setCleaning] = useState(view.cleaningFee ? String(view.cleaningFee) : "2000");
  const [rules, setRules] = useState(view.rules);
  const [chapters, setChapters] = useState<string[]>(view.videoChapters.length ? view.videoChapters : CHAPTERS.map((c) => c[0]));
  const [gift, setGift] = useState(view.reviewGift ?? "");
  const [videoBusy, setVideoBusy] = useState(false);

  const n = (s: string) => (s.trim() === "" ? null : Number(s.replace(/\s/g, "").replace(",", ".")));
  const missingStep = (s: Step) => view.missing.some((m) => STEP_OF[m.step] === s);

  async function patch(stepKey: "basics" | "inside" | "kit" | "rules" | "delivery", data: unknown) {
    const r = await api<{ bath?: BathView; warnings?: string[]; fields?: string[] }>(`/api/owner/baths/${view.id}`, "PATCH", { step: stepKey, data });
    if (!r.ok || !r.data.bath) throw new Error(r.data.fields?.length ? `Проверьте поля: ${r.data.fields.join(", ")}` : "Не удалось сохранить.");
    setView(r.data.bath);
    return r.data.warnings ?? [];
  }

  const insideData = (cl = checklist) => ({ year: n(year) ?? view.year ?? 0, capacity: n(capacity) ?? view.capacity ?? 0, sizeText, material: view.material, weightKg: n(weight), heatMinutes: n(heat), manufacturer, checklist: cl });
  const rulesData = () => ({ deposit: n(deposit) ?? 0, cleaningFee: cleanOn ? (n(cleaning) ?? 0) : 0, rules, reviewGift: gift || null, videoChapters: chapters });

  async function saveStep(s: Step): Promise<boolean> {
    setBusy(true);
    setMsg(null);
    try {
      let warnings: string[] = [];
      if (s === 1) {
        const d1 = n(day1) ?? 0;
        if (d1 > 0 && title.trim().length >= 3) warnings = await patch("basics", {
          title,
          type,
          description,
          prices: { day1: d1, day2: n(day2) ?? d1, day3plus: n(day3) ?? n(day2) ?? d1 },
          hourly: hourlyOn ? { minHours, packagePrice: pkg, extraHourPrice: extra, reducedHourPrice: reduced || null } : null,
        });
        if (n(year) && n(capacity)) await patch("inside", insideData());
        const t = view.delivery.tariff;
        await patch("delivery", {
          selfPickup,
          baseAddress: baseAddr,
          lat: basePt?.lat ?? null,
          lng: basePt?.lng ?? null,
          radiusKm: view.delivery.radiusKm ?? 30,
          tariff: { baseFee: t.baseFee, freeKm: t.freeKm || 10, pricePerKm: t.pricePerKm || 100, nightSurcharge: night ? t.nightSurcharge || 1000 : 0 },
          windows: [1, 2, 3, 4, 5, 6, 7].flatMap((weekday) => [
            { weekday, from: dWin[0]!, to: dWin[1]!, leg: "delivery" as const },
            { weekday, from: pWin[0]!, to: pWin[1]!, leg: "pickup" as const },
          ]),
        });
        if (n(deposit) !== null) await patch("rules", { ...rulesData(), cleaningFee: view.cleaningFee ?? 0, rules: view.rules });
      } else if (s === 2) {
        warnings = await patch("inside", insideData());
      } else if (s === 3) {
        await patch("kit", { kit: kit.filter((k) => k.on && k.qty.trim() && k.label.trim()).map((k) => ({ item: k.item, label: k.label, qty: k.qty.trim(), note: k.note.trim() })) });
        for (const c of cat) {
          if (c.id) {
            const before = extras.find((e) => e.id === c.id);
            if (before && (before.active !== c.on || before.price !== c.price)) await api(`/api/owner/extras/${c.id}`, "PATCH", { active: c.on, price: c.price });
          } else if (c.on) {
            const r = await api<{ id?: string }>("/api/owner/extras", "POST", { category: c.category, title: c.title, note: c.note, price: c.price });
            // Новый id — через setCat, а не правкой объекта состояния: повторное сохранение не создаст дубль
            const id = r.ok ? r.data.id : undefined;
            if (id) setCat((prev) => prev.map((x) => (x.category === c.category && x.title === c.title ? { ...x, id } : x)));
          }
        }
      } else {
        warnings = await patch("rules", rulesData());
      }
      setMsg({ ok: true, text: warnings.length ? `Сохранено. ${warnings.join(". ")}` : "Сохранено" });
      return true;
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : "Не удалось сохранить." });
      return false;
    } finally {
      setBusy(false);
    }
  }

  /** Переход по шагам: сохраняем текущий шаг; незаполненный черновик не мешает перейти — недостающее видно в списке на шаге 4. */
  async function go(s: Step) {
    await saveStep(step);
    setStep(s);
    window.scrollTo({ top: 0 });
  }

  async function reload() {
    const r = await api<BathView>(`/api/owner/baths/${view.id}`, "GET");
    if (r.ok) setView(r.data);
  }

  async function submit() {
    if (!(await saveStep(4))) return;
    setBusy(true);
    const r = await api<{ error?: string }>(`/api/owner/baths/${view.id}/submit`, "POST");
    setBusy(false);
    if (!r.ok) return setMsg({ ok: false, text: r.data.error === "incomplete" ? "Заполните отмеченные пункты." : "Не удалось отправить." });
    await reload();
    setMsg({ ok: true, text: "Отправлено на проверку. Проверка новой бани — до 24 часов, мы сообщим о решении." });
  }

  const canSubmit = view.status === "draft" || view.status === "rejected";
  const d1 = n(day1) ?? 0;
  const d2 = n(day2) ?? d1;
  const d3 = n(day3) ?? d2;
  const hourCalc = (h: number) => (h <= minHours ? { how: `пакет ${minHours} ч`, sum: pkg } : h < 5 ? { how: `пакет + ${h - minHours} × ${rubS(extra)}`, sum: pkg + (h - minHours) * extra } : { how: `${h} × ${rubS(reduced || extra)}`, sum: h * (reduced || extra) });
  const deliveryPrice = view.delivery.tariff.pricePerKm || 100;

  return (
    <>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "12px" }}>
          <h1 className="ch">{view.status === "draft" ? "Новая баня" : view.title}</h1>
          <span className={view.status === "published" ? "pill ok" : view.status === "rejected" ? "pill bad" : "pill wait"} data-testid="bath-status">
            {STATUS_LABELS[view.status] ?? view.status}
          </span>
        </div>
        <button type="button" className="pbtn line" disabled={busy} onClick={() => void saveStep(step)}>
          Сохранить черновик
        </button>
      </div>
      {view.status === "rejected" && view.moderationNote && <p style={{ margin: 0, padding: "10px 14px", borderRadius: "12px", background: "#fbebeb", color: "#8a2c2c", fontWeight: 700 }}>Модератор: {view.moderationNote}</p>}
      {view.status === "published" && <p style={{ margin: 0, padding: "10px 14px", borderRadius: "12px", background: "#f9eeda", color: "#7b5a12", fontSize: "14px" }}>Цены, комплект, правила и доставку можно менять сразу. Изменение названия, типа или описания отправит баню на повторную проверку.</p>}

      <nav style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(180px, 100%), 1fr))", gap: "8px" }} aria-label="Шаги">
        {STEPS.map((s) => {
          const cur = s.n === step;
          const done = s.n < step || (!missingStep(s.n) && s.n !== step && view.missing.length < 8);
          return (
            <button key={s.n} type="button" aria-current={cur ? "step" : undefined} aria-label={`Шаг ${s.n}: ${s.label}`} onClick={() => void go(s.n)} style={{ display: "flex", alignItems: "center", gap: "10px", padding: "12px 14px", borderRadius: "12px", border: 0, borderBottom: `4px solid ${cur || s.n < step ? "#c9962f" : "#e6e0d6"}`, background: cur ? "#fbf3e0" : "#f6f3ee", font: "700 14px var(--font-manrope)", color: "#15263b", cursor: "pointer", textAlign: "left" }}>
              <span style={{ flex: "none", width: "26px", height: "26px", borderRadius: "50%", display: "inline-flex", alignItems: "center", justifyContent: "center", background: cur || s.n < step ? "#15263b" : "#ffffff", color: cur || s.n < step ? "#ffffff" : "#5a4a3c", fontWeight: 800 }}>{s.n < step && done ? "✓" : s.n}</span>
              {s.label}
              {missingStep(s.n) && <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: "#c9962f" }} aria-label="нужно заполнить" />}
            </button>
          );
        })}
      </nav>

      {step === 1 && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(420px, 100%), 1fr))", gap: "16px", alignItems: "start" }}>
            <Card title="Основное">
              <label style={lbl}>
                НАЗВАНИЕ
                <input aria-label="Название" style={inp} value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} />
              </label>
              <div className="grid2">
                <label style={lbl}>
                  ТИП
                  <select aria-label="Тип" style={inp} value={type} onChange={(e) => setType(e.target.value as BathTypeCode)}>
                    {Object.entries(BATH_TYPES).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>
                <label style={lbl}>
                  ГОД ПРОИЗВОДСТВА *
                  <input aria-label="Год производства" style={inp} inputMode="numeric" value={year} onChange={(e) => setYear(e.target.value)} />
                </label>
              </div>
              <div className="grid3">
                <label style={lbl}>
                  ДЛИНА, М
                  <input aria-label="Длина, м" style={inp} value={sizeText} maxLength={60} onChange={(e) => setSizeText(e.target.value)} />
                </label>
                <label style={lbl}>
                  ВМЕСТИМОСТЬ
                  <input aria-label="Вместимость" style={inp} inputMode="numeric" value={capacity} onChange={(e) => setCapacity(e.target.value)} />
                </label>
                <label style={lbl}>
                  ПРОГРЕВ, МИН
                  <input aria-label="Прогрев, мин" style={inp} inputMode="numeric" value={heat} onChange={(e) => setHeat(e.target.value)} />
                </label>
              </div>
              <div className="grid2">
                <label style={lbl}>
                  ПРОИЗВОДИТЕЛЬ
                  <input aria-label="Производитель" style={inp} value={manufacturer} maxLength={80} onChange={(e) => setManufacturer(e.target.value)} />
                </label>
                <label style={lbl}>
                  ВЕС С ПРИЦЕПОМ, КГ
                  <input aria-label="Вес с прицепом, кг" style={inp} inputMode="numeric" value={weight} onChange={(e) => setWeight(e.target.value)} />
                </label>
              </div>
              <label style={lbl}>
                ОПИСАНИЕ
                <textarea aria-label="Описание" rows={4} style={{ ...inp, height: "auto", padding: "10px 12px", resize: "vertical" }} value={description} maxLength={3000} onChange={(e) => setDescription(e.target.value)} placeholder="Кедровая бочка с панорамным окном, печь на дровах, бак 50 л." />
              </label>
            </Card>

            <Card title="Цена и где стоит">
              <div className="grid3">
                <label style={lbl}>
                  СУТКИ ПРИ АРЕНДЕ НА 1 СУТКИ
                  <input aria-label="Аренда на 1 сутки" style={inp} inputMode="numeric" value={day1} onChange={(e) => setDay1(e.target.value)} placeholder="10 000" />
                </label>
                <label style={lbl}>
                  НА 2 СУТОК
                  <input aria-label="Аренда на 2 суток" style={inp} inputMode="numeric" value={day2} onChange={(e) => setDay2(e.target.value)} placeholder="9 000" />
                </label>
                <label style={lbl}>
                  ОТ 3 СУТОК
                  <input aria-label="Аренда от 3 суток" style={inp} inputMode="numeric" value={day3} onChange={(e) => setDay3(e.target.value)} placeholder="7 000" />
                </label>
              </div>
              {d1 > 0 && (
                <span style={{ fontSize: "12px", color: "#5a4a3c" }} data-testid="day-calc">
                  Цена за одни сутки снижается с длительностью. Клиент заплатит: 1 сутки — {rubS(d1)}, 2 суток — {rubS(d2 * 2)}, 3 суток — {rubS(d3 * 3)}, 5 суток — {rubS(d3 * 5)}.
                </span>
              )}
              <Switch on={hourlyOn} label="⏱ Сдаю почасово" onChange={setHourlyOn} />
              {hourlyOn && (
                <div style={{ display: "flex", flexDirection: "column", gap: "10px", padding: "14px", borderRadius: "12px", background: "#ffffff", border: "1px solid #e6e0d6" }}>
                  <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
                    <strong style={{ fontSize: "14px" }}>Минимальный заказ</strong>
                    <span style={{ display: "flex", flexWrap: "wrap", gap: "4px" }} role="radiogroup" aria-label="Минимальный заказ">
                      {[1, 2, 3, 4, 5, 6].map((h) => (
                        <button key={h} type="button" role="radio" aria-checked={minHours === h} aria-label={`Минимум ${h} ч`} onClick={() => setMinHours(h)} style={{ minWidth: "38px", height: "30px", borderRadius: "8px", border: `1.5px solid ${minHours === h ? "#15263b" : "#e6e0d6"}`, background: minHours === h ? "#15263b" : "#ffffff", color: minHours === h ? "#ffffff" : "#15263b", font: "800 12px var(--font-manrope)", cursor: "pointer" }}>
                          {h} ч
                        </button>
                      ))}
                    </span>
                  </div>
                  {(
                    [
                      [`Первые ${minHours} ч`, "минимальный пакет", "Пакет", pkg, setPkg],
                      ["Каждый доп. час", "сверх минимального пакета", "Доп. час", extra, setExtra],
                      ["Час при заказе от 5 до 12 ч", "все часы по сниженной цене", "Час от 5 ч", reduced, setReduced],
                    ] as const
                  ).map(([t, sub, aria, v, set]) => (
                    <div key={aria} style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
                      <span style={{ display: "flex", flexDirection: "column" }}>
                        <strong style={{ fontSize: "14px" }}>{t}</strong>
                        <span style={{ fontSize: "11px", color: "#7b3f22" }}>{sub}</span>
                      </span>
                      <Stepper label={aria} value={v} onChange={set} step={100} />
                    </div>
                  ))}
                  <span style={{ fontSize: "11px", color: "#5a4a3c" }}>Больше 12 ч — по цене суток. Почасовой заказ никогда не выйдет дороже суток.</span>
                  <div style={{ display: "flex", flexDirection: "column", gap: "4px", padding: "10px 12px", borderRadius: "12px", background: "#fbf3e0", fontSize: "12px" }} data-testid="hour-calc">
                    <strong>Так посчитаем клиенту:</strong>
                    {[minHours, Math.max(minHours + 1, 4), 6, 10].map((h) => {
                      const c = hourCalc(h);
                      return (
                        <div key={h} style={{ display: "flex", justifyContent: "space-between" }}>
                          <span>
                            {h} ч · {c.how}
                          </span>
                          <b>{rubS(c.sum)}</b>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
              <div style={{ display: "flex", flexDirection: "column", gap: "10px", padding: "14px", borderRadius: "12px", background: "#ffffff", border: "1px solid #e6e0d6" }}>
                <strong style={{ fontSize: "14px" }}>Когда возите эту баню</strong>
                {(
                  [
                    ["Привоз к клиенту", "Привоз", dWin, setDWin],
                    ["Забор от клиента", "Забор", pWin, setPWin],
                  ] as const
                ).map(([t, aria, w, set]) => (
                  <div key={aria} style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "8px", fontSize: "14px" }}>
                    <span>{t}</span>
                    <span style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "6px" }}>
                      с <Stepper label={`${aria} с`} value={w[0]!} onChange={(v) => set([Math.min(v, w[1]! - 30), w[1]!])} step={30} max={1410} format={formatHHMM} />
                      до <Stepper label={`${aria} до`} value={w[1]!} onChange={(v) => set([w[0]!, Math.max(v, w[0]! + 30)])} step={30} max={1440} format={formatHHMM} />
                    </span>
                  </div>
                ))}
                <Switch on={night} label="🌙 Ночные заказы вне интервалов" note="Например, с 22:00 на 6 ч — до 04:00: привезёте к началу, заберёте в конце. С ночной надбавкой." onChange={setNight} />
                <span style={{ fontSize: "11px", color: "#5a4a3c" }}>Клиент выберет время доставки и забора только внутри этих интервалов{night ? " или ночью с надбавкой" : ""}.</span>
              </div>
              <label style={{ ...lbl, maxWidth: "320px" }}>
                ЗАЛОГ
                <input aria-label="Залог, ₽" style={inp} inputMode="numeric" value={deposit} onChange={(e) => setDeposit(e.target.value)} placeholder="10 000" />
              </label>
              <label style={{ ...lbl, position: "relative" }}>
                АДРЕС БАЗЫ (ОТКУДА ВЕЗЁМ)
                <input
                  aria-label="Адрес базы"
                  style={inp}
                  value={baseAddr}
                  placeholder="Истра, ул. Заводская, 3"
                  onChange={(e) => {
                    const v = e.target.value;
                    setBaseAddr(v);
                    if (timer.current) clearTimeout(timer.current);
                    timer.current = setTimeout(async () => {
                      if (v.trim().length < 2) return setCities([]);
                      const r = await fetch(`/api/cities?q=${encodeURIComponent(v.split(",")[0] ?? v)}`);
                      if (r.ok) setCities(((await r.json()) as { items: City[] }).items);
                    }, 200);
                  }}
                />
                {cities.length > 0 && (
                  <ul role="listbox" style={{ position: "absolute", top: "100%", left: 0, right: 0, zIndex: 10, margin: "4px 0 0", padding: 0, listStyle: "none", background: "#fff", borderRadius: "12px", boxShadow: "0 8px 24px rgba(21,38,59,.18)", letterSpacing: 0 }}>
                    {cities.map((c) => (
                      <li key={`${c.name}-${c.region}`} role="option" aria-selected={false}>
                        <button
                          type="button"
                          onClick={() => {
                            setBaseAddr((a) => (a.includes(",") ? a : `${c.name}, ${c.region}`));
                            setBasePt({ lat: c.lat, lng: c.lng });
                            setCities([]);
                          }}
                          style={{ width: "100%", minHeight: "44px", padding: "0 12px", border: 0, background: "#fff", textAlign: "left", font: "600 14px var(--font-manrope)", color: "#15263b", cursor: "pointer" }}
                        >
                          {c.name} <span style={{ color: "#5a4a3c", fontSize: "12px" }}>{c.region}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </label>
              {basePt ? (
                <div style={{ borderRadius: "12px", overflow: "hidden" }}>
                  <OsmMap height={200} testId="base-map" ariaLabel="Карта: точка базы бани" markers={[{ id: "base", kind: "base", lat: basePt.lat, lng: basePt.lng, caption: "Стоянка бани", primary: true }]} circles={[{ id: "zone", lat: basePt.lat, lng: basePt.lng, radiusKm: view.delivery.radiusKm ?? 30 }]} />
                </div>
              ) : (
                <div className="ph" style={{ height: "120px" }} aria-hidden="true">
                  КАРТА · ТОЧКА БАЗЫ — ВЫБЕРИТЕ ГОРОД ИЗ ПОДСКАЗОК
                </div>
              )}
              <label className="chk">
                <input type="checkbox" checked={selfPickup} onChange={(e) => setSelfPickup(e.target.checked)} /> Возможен самовывоз со стоянки
              </label>
              <div style={lbl}>
                ДОСТАВКА
                <span style={{ ...inp, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  {deliveryPrice} ₽/км · до {view.delivery.radiusKm ?? 30} км
                  <a href="/owner/delivery" style={{ fontSize: "14px", fontWeight: 800 }}>
                    изменить
                  </a>
                </span>
              </div>
            </Card>
          </div>
          <Photos view={view} onChanged={reload} />
          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <button type="button" className="pbtn" disabled={busy} onClick={() => void go(2)} style={{ minHeight: "48px", padding: "0 28px" }}>
              Дальше — что внутри →
            </button>
          </div>
        </>
      )}

      {step === 2 && (
        <>
          <p style={{ margin: 0, fontSize: "14px", color: "#5a4a3c" }}>Отметьте всё, что есть. На карточке клиент увидит компактный чек-лист «Что внутри». Чем подробнее — тем меньше вопросов и отказов.</p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(300px, 100%), 1fr))", gap: "12px", alignItems: "start" }}>
            {(Object.entries(CHECKLIST) as [ChecklistGroup, (typeof CHECKLIST)[ChecklistGroup]][]).map(([g, def]) => (
              <fieldset key={g} className="card" style={{ border: 0, margin: 0, gap: "6px" }}>
                <legend className="tag" style={{ padding: 0, marginBottom: "6px" }}>
                  {def.title.toUpperCase()}
                </legend>
                {Object.entries(def.items).map(([k, label]) => {
                  const on = k in (checklist[g] ?? {});
                  return (
                    <div key={k} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px", minHeight: "44px" }}>
                      <label className="chk" style={{ flex: "1 1 160px" }}>
                        <input
                          type="checkbox"
                          checked={on}
                          onChange={() =>
                            setChecklist((c) => {
                              const cur = { ...(c[g] ?? {}) };
                              if (k in cur) delete cur[k];
                              else cur[k] = "";
                              return { ...c, [g]: cur };
                            })
                          }
                        />
                        {label}
                      </label>
                      {on && <input aria-label={`${label}: уточнение`} value={checklist[g]?.[k] ?? ""} maxLength={60} placeholder="уточнение" onChange={(e) => setChecklist((c) => ({ ...c, [g]: { ...(c[g] ?? {}), [k]: e.target.value } }))} style={{ ...inp, height: "34px", width: "150px", fontSize: "14px" }} />}
                    </div>
                  );
                })}
              </fieldset>
            ))}
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", gap: "12px" }}>
            <button type="button" className="pbtn line" onClick={() => void go(1)}>
              ← Назад
            </button>
            <button type="button" className="pbtn" disabled={busy} onClick={() => void go(3)} style={{ minHeight: "48px", padding: "0 28px" }}>
              Дальше — комплект и допы →
            </button>
          </div>
        </>
      )}

      {step === 3 && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(440px, 100%), 1fr))", gap: "16px", alignItems: "start" }}>
            <Card title="Входит в комплект — бесплатно">
              <span style={{ fontSize: "14px", color: "#5a4a3c" }}>Что клиент получит в цене аренды. Количество и уточнение — обязательно.</span>
              <div style={{ display: "grid", gridTemplateColumns: "minmax(140px, 1.3fr) minmax(80px, .8fr) minmax(120px, 1.4fr)", gap: "8px", alignItems: "center", fontSize: "14px" }} data-testid="kit-table">
                <span className="tag" style={{ color: "#5a4a3c" }}>
                  ПОЗИЦИЯ
                </span>
                <span className="tag" style={{ color: "#5a4a3c" }}>
                  СКОЛЬКО
                </span>
                <span className="tag" style={{ color: "#5a4a3c" }}>
                  КАКОЙ / УТОЧНЕНИЕ
                </span>
                {kit.map((k, i) => (
                  <div key={k.item} style={{ display: "contents" }}>
                    {k.custom ? (
                      <input aria-label="Новая позиция: название" value={k.label} placeholder="Название" onChange={(e) => setKit((rows) => rows.map((r, j) => (j === i ? { ...r, label: e.target.value } : r)))} style={{ ...inp, height: "38px" }} />
                    ) : (
                      <label className="chk">
                        <input type="checkbox" checked={k.on} onChange={() => setKit((rows) => rows.map((r, j) => (j === i ? { ...r, on: !r.on } : r)))} />
                        {k.label}
                      </label>
                    )}
                    <input aria-label={`${k.custom ? "Новая позиция" : k.label}: сколько`} value={k.qty} maxLength={20} placeholder="1 шт" onChange={(e) => setKit((rows) => rows.map((r, j) => (j === i ? { ...r, qty: e.target.value, on: true } : r)))} style={{ ...inp, height: "38px" }} />
                    <input aria-label={`${k.custom ? "Новая позиция" : k.label}: уточнение`} value={k.note} maxLength={80} placeholder="какой / уточнение" onChange={(e) => setKit((rows) => rows.map((r, j) => (j === i ? { ...r, note: e.target.value } : r)))} style={{ ...inp, height: "38px" }} />
                  </div>
                ))}
              </div>
              <button type="button" onClick={() => setKit((rows) => [...rows, { item: `custom-${rows.length + 1}`, label: "", on: true, qty: "", note: "", custom: true }])} style={{ alignSelf: "flex-start", border: 0, padding: 0, background: "transparent", textDecoration: "underline", font: "800 14px var(--font-manrope)", color: "#15263b", cursor: "pointer" }}>
                + Добавить позицию
              </button>
            </Card>
            <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
              <Card title="Платные допы и ваши цены">
                <span style={{ fontSize: "14px", color: "#5a4a3c" }}>Отметьте, что можете привезти. Цены подставлены средние — поменяйте на свои. Допы общие для всех ваших бань.</span>
                {(Object.keys(EXTRA_CATEGORIES) as ExtraCategory[]).map((cg) => {
                  const items = cat.map((c, i) => ({ c, i })).filter(({ c }) => c.category === cg && (allCat || c.top || c.on));
                  if (!items.length) return null;
                  return (
                    <div key={cg} style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                      <span className="tag">{EXTRA_CATEGORIES[cg].toUpperCase()}</span>
                      {items.map(({ c, i }) => (
                        <div key={`${c.category}-${c.title}`} style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                          <label className="chk" style={{ flex: 1 }}>
                            <input type="checkbox" checked={c.on} onChange={() => setCat((rows) => rows.map((r, j) => (j === i ? { ...r, on: !r.on } : r)))} />
                            <span style={{ display: "flex", flexDirection: "column" }}>
                              {c.title}
                              <span style={{ fontSize: "11px", fontWeight: 500, color: "#6f6a64" }}>{c.note}</span>
                            </span>
                          </label>
                          <input aria-label={`${c.title}: цена`} inputMode="numeric" value={c.price} onChange={(e) => setCat((rows) => rows.map((r, j) => (j === i ? { ...r, price: Math.max(0, Math.min(100_000, Number(e.target.value.replace(/\D/g, "")) || 0)) } : r)))} style={{ ...inp, width: "110px", height: "38px", textAlign: "right" }} />
                        </div>
                      ))}
                    </div>
                  );
                })}
                <button type="button" onClick={() => setAllCat((a) => !a)} style={{ alignSelf: "flex-start", border: 0, padding: 0, background: "transparent", textDecoration: "underline", font: "800 14px var(--font-manrope)", color: "#15263b", cursor: "pointer" }}>
                  {allCat ? "Свернуть каталог" : `Показать все ${EXTRA_CATALOG.length} допов из каталога →`}
                </button>
              </Card>
              <section className="card" style={{ background: "#fbf3e0", border: "1.5px solid #c9962f" }} aria-label="Фирменные допы">
                <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "baseline", gap: "8px" }}>
                  <h2>★ Фирменные допы</h2>
                  <span style={{ font: "800 11px var(--font-manrope)", color: "#3e6a4a" }}>ТАРИФ «БРЕНД»</span>
                </div>
                {brand.owned.length > 0 && <p style={{ margin: 0, fontSize: "14px" }}>Уже есть у вас: {brand.owned.join(", ")} — они автоматически доступны и для этой бани.</p>}
                <p style={{ margin: 0, fontSize: "14px", color: "#5a4a3c" }}>Инвентарь общий для всех ваших бань. Добавьте бассейн, шатёр или мангал — и баня будет продаваться лучше.</p>
                <a href="/owner/brand" className="pbtn" style={{ justifyContent: "center" }} onClick={() => void saveStep(3)}>
                  ★ Купить и разместить фирменные допы →
                </a>
                <span style={{ fontSize: "12px", color: "#5a4a3c" }}>Черновик бани сохранится — вернётесь к этому шагу.</span>
              </section>
              {tubs.length > 0 && (
                <section className="card" aria-label="Чаны и купели рядом с баней">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: "8px" }}>
                    <h2>Ваши чаны и купели рядом с этой баней</h2>
                    <span style={{ font: "800 11px var(--font-manrope)", color: "#7b3f22" }}>ПЛАТНАЯ УСЛУГА</span>
                  </div>
                  <p style={{ margin: 0, fontSize: "14px", lineHeight: "19px" }}>
                    У вас есть отдельно сдаваемые: <b>{tubs.join(", ")}</b>. Услуга «Показ допов» показывает их клиенту прямо под этой баней — в поиске и в блоке «Ещё у этого владельца» с кнопкой «Заказать». Без услуги чан виден только в вашем профиле.
                  </p>
                  <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "10px", padding: "12px", borderRadius: "12px", background: svcOn ? "#e5f4e4" : "#ffffff", border: `1.5px solid ${svcOn ? "#3e6a4a" : "#c9962f"}` }}>
                    <span style={{ flex: 1, display: "flex", flexDirection: "column", fontSize: "14px" }}>
                      <b>{svcOn ? "✓ «Показ допов» подключена · 2 000 ₽/мес" : "«Показ допов» не подключена"}</b>
                      <span className="muted">{svcOn ? "Списывается из выплат. Действует для всех ваших бань." : "2 000 ₽/мес из выплат · для всех ваших бань"}</span>
                    </span>
                    <button
                      type="button"
                      aria-label={`${svcOn ? "Отключить" : "Подключить"}: Показ допов в выдаче`}
                      onClick={async () => {
                        const r = await api("/api/owner/services", "POST", { code: "show_extras", active: !svcOn });
                        if (r.ok) setSvcOn(!svcOn);
                      }}
                      className={svcOn ? "pbtn line" : "pbtn"}
                    >
                      {svcOn ? "Отключить" : "Подключить за 2 000 ₽/мес"}
                    </button>
                  </div>
                </section>
              )}
            </div>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", gap: "12px" }}>
            <button type="button" className="pbtn line" onClick={() => void go(2)}>
              ← Назад
            </button>
            <button type="button" className="pbtn" disabled={busy} onClick={() => void go(4)} style={{ minHeight: "48px", padding: "0 28px" }}>
              Дальше — правила и видео →
            </button>
          </div>
        </>
      )}

      {step === 4 && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(360px, 100%), 1fr))", gap: "16px", alignItems: "start" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: "16px", gridColumn: "span 1", minWidth: 0 }}>
            <Card title="Отмена брони" aside={<span className="tag">ПРАВИЛО ПЛАТФОРМЫ</span>}>
              <span style={{ fontSize: "14px", color: "#5a4a3c" }} data-testid="cancel-rule">
                Одинаково для всех бань — владелец не меняет. Клиент видит эти условия до оплаты. Удержанная сумма делится пополам: половина — вам в выплату, половина — платформе.
              </span>
              {(
                [
                  ["0 %", "отмена раньше чем за 12 ч до доставки — деньги клиенту полностью", ""],
                  ["15 %", "отмена за 12–3 ч — удерживаем с клиента за сорванный заказ", "7,5 % вам"],
                  ["30 %", "отмена менее чем за 3 ч — удерживаем с клиента", "15 % вам"],
                ] as const
              ).map(([p, t, you]) => (
                <div key={p} style={{ display: "flex", gap: "12px", alignItems: "baseline", fontSize: "14px" }}>
                  <strong style={{ minWidth: "44px", fontSize: "18px" }}>{p}</strong>
                  <span>
                    {t}
                    {you && (
                      <>
                        {" · "}
                        <b style={{ color: "#3e6a4a" }}>{you}</b>
                      </>
                    )}
                  </span>
                </div>
              ))}
              <p style={{ margin: 0, padding: "10px 12px", borderRadius: "12px", background: "#ffffff", fontSize: "14px" }}>
                📵 <b>Контакты — за 3 часа до доставки.</b> Раньше ни вы, ни клиент не видите телефонов друг друга: только чат платформы. За 3 часа до доставки телефоны открываются обоим.
              </p>
              <span style={{ fontSize: "12px", color: "#5a4a3c" }}>Интервалы доставки и забора, почасовые цены и ночные заказы задаются на шаге «Основное и фото» → «Цена и где стоит».</span>
            </Card>
            <Card title="Уборка">
              <Switch on={cleanOn} label="Удерживать из залога, если баню сдали грязной" onChange={setCleanOn} />
              {cleanOn && (
                <label style={{ ...lbl, maxWidth: "260px" }}>
                  СУММА УДЕРЖАНИЯ
                  <input aria-label="Сумма за уборку, ₽" style={inp} inputMode="numeric" value={cleaning} onChange={(e) => setCleaning(e.target.value)} />
                </label>
              )}
              <span style={{ fontSize: "12px", color: "#5a4a3c" }}>Клиент увидит эту сумму до оплаты. Удержание — только по фото-акту при сдаче.</span>
            </Card>
            <Card title="Инструкция к бане — видео" aside={<span className="pill ok">РЕКОМЕНДУЕМ</span>}>
              <span style={{ fontSize: "14px", color: "#5a4a3c" }}>Клиент увидит видео в приложении, когда баню привезут. Не придётся каждый раз объяснять, где что включается.</span>
              {view.video && <video src={view.video.url} controls style={{ width: "100%", maxWidth: "260px", aspectRatio: "9 / 16", borderRadius: "12px", background: "#15263b" }} data-testid="bath-video" />}
              <label className="pbtn dark" style={{ alignSelf: "flex-start", cursor: "pointer" }}>
                {videoBusy ? "Загрузка…" : view.video ? "Заменить видео" : "Загрузить видео"}
                <input
                  type="file"
                  accept="video/mp4,video/quicktime"
                  aria-label="Загрузить видео"
                  disabled={videoBusy}
                  style={{ position: "absolute", width: "1px", height: "1px", opacity: 0 }}
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    setVideoBusy(true);
                    setMsg(null);
                    const fd = new FormData();
                    fd.set("bathId", view.id);
                    fd.set("file", f);
                    const r = await fetch("/api/media/video", { method: "POST", body: fd });
                    setVideoBusy(false);
                    if (!r.ok) {
                      const code = ((await r.json().catch(() => ({}))) as { error?: string }).error;
                      setMsg({ ok: false, text: code === "too_large" ? "Видео больше 100 МБ." : code === "unsupported_type" ? "Нужен файл MP4 или MOV." : "Не удалось загрузить видео." });
                    } else {
                      setMsg({ ok: true, text: "Видео загружено" });
                      await reload();
                    }
                  }}
                />
              </label>
              <span style={{ fontSize: "12px", color: "#5a4a3c" }}>
                <b>Формат:</b> вертикальное видео 9:16, от 1 до 5 минут, MP4 или MOV. Снимайте при дневном свете, говорите в кадре.
              </span>
              <strong style={{ fontSize: "14px" }}>Что показать — разделы видео</strong>
              {CHAPTERS.map(([k, t]) => (
                <label key={k} className="chk">
                  <input type="checkbox" checked={chapters.includes(k)} onChange={() => setChapters((c) => (c.includes(k) ? c.filter((x) => x !== k) : [...c, k]))} />
                  {t}
                </label>
              ))}
              <span style={{ fontSize: "12px", color: "#5a4a3c" }}>Отмеченные разделы станут закладками в видео — клиент сразу перейдёт к нужному месту. Перед публикацией видео проверяет модератор.</span>
            </Card>
            <Card title="Правила бани">
              <textarea aria-label="Правила бани" rows={4} style={{ ...inp, height: "auto", padding: "10px 12px", resize: "vertical" }} value={rules} maxLength={3000} onChange={(e) => setRules(e.target.value)} placeholder="Не курить внутри, не лить воду на печь сверху…" />
            </Card>
            <Card title="Подарок за отзыв">
              <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }} role="radiogroup" aria-label="Подарок за отзыв">
                {GIFTS.map(([k, t]) => (
                  <button key={k} type="button" role="radio" aria-checked={gift === k} onClick={() => setGift(k)} className={gift === k ? "pill navy" : "pill"} style={{ border: 0, minHeight: "44px", padding: "0 12px", cursor: "pointer" }}>
                    {t}
                  </button>
                ))}
              </div>
            </Card>
          </div>
          <aside className="card" style={{ position: "sticky", top: "16px" }} aria-label="Так увидит клиент">
            <span className="tag">ТАК УВИДИТ КЛИЕНТ</span>
            <strong style={{ fontSize: "16px" }}>Правила владельца</strong>
            {(
              [
                ["Доставка", `${view.delivery.windows.length ? `привоз ${formatHHMM(dWin[0]!)}–${formatHHMM(dWin[1]!)}, забор ${formatHHMM(pWin[0]!)}–${formatHHMM(pWin[1]!)}` : "по договорённости"}${night ? ", ночью — с надбавкой" : ""}`],
                ["Если сдать баню грязной", cleanOn ? `удержим ${rubS(n(cleaning) ?? 0)}` : "без удержания"],
                ["Отмена", "бесплатно за 12 ч · 3–12 ч: −15 % · < 3 ч: −30 %"],
                ["Подарок за отзыв", gift === "discount10" ? "скидка 10 %" : gift === "brooms" ? "веники в подарок" : "нет"],
                ["Инструкция", view.video ? `▶ видео, ${chapters.length} разделов` : "видео пока нет"],
              ] as const
            ).map(([k, v]) => (
              <div key={k} style={{ display: "flex", justifyContent: "space-between", gap: "10px", padding: "8px 0", borderBottom: "1px solid #e6e0d6", fontSize: "14px" }}>
                <span className="muted">{k}</span>
                <strong style={{ textAlign: "right" }}>{v}</strong>
              </div>
            ))}
            <span style={{ fontSize: "12px", color: "#5a4a3c" }}>Условия отмены одинаковы на всей платформе: видны в карточке бани, на шаге оплаты и в подтверждении брони.</span>
          </aside>
          <div style={{ gridColumn: "1 / -1", display: "flex", flexDirection: "column", gap: "12px" }}>
            {canSubmit && (
              <section className="card" aria-label="Отправка на проверку">
                {view.missing.length > 0 ? (
                  <ul style={{ margin: 0, paddingLeft: "18px", fontSize: "14px" }} data-testid="missing-list">
                    {view.missing.map((m) => (
                      <li key={`${m.step}-${m.field}`}>
                        {m.message}{" "}
                        <button type="button" onClick={() => void go(STEP_OF[m.step] as Step)} style={{ border: 0, padding: 0, background: "transparent", textDecoration: "underline", font: "700 14px var(--font-manrope)", color: "#15263b", cursor: "pointer" }}>
                          шаг {STEP_OF[m.step]}
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p style={{ margin: 0, color: "#2f5a3a", fontWeight: 700 }}>Всё обязательное заполнено. Проверка новой бани — до 24 часов.</p>
                )}
              </section>
            )}
            <div style={{ display: "flex", justifyContent: "space-between", gap: "12px" }}>
              <button type="button" className="pbtn line" onClick={() => void go(3)}>
                ← Назад
              </button>
              {canSubmit ? (
                <button type="button" className="pbtn" disabled={busy || view.missing.length > 0} onClick={() => void submit()} style={{ minHeight: "48px", padding: "0 28px" }}>
                  Отправить на проверку
                </button>
              ) : (
                <button type="button" className="pbtn" disabled={busy} onClick={() => void saveStep(4)} style={{ minHeight: "48px", padding: "0 28px" }}>
                  Сохранить правила
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {msg && (
        <p role={msg.ok ? "status" : "alert"} data-testid="wizard-message" style={{ position: "sticky", bottom: "12px", margin: 0, padding: "12px 16px", borderRadius: "12px", background: msg.ok ? "#e5f4e4" : "#fbebeb", color: msg.ok ? "#2f5a3a" : "#8a2c2c", fontWeight: 700, boxShadow: "0 6px 20px rgba(21,38,59,.12)" }}>
          {msg.text}
        </p>
      )}
    </>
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
        setError(code === "too_large" ? `«${file.name}» больше 10 МБ` : code === "unsupported_type" ? `«${file.name}» — не JPEG, PNG или WebP` : code === "forbidden" ? `Не больше ${MAX_PHOTOS} фото` : `Не удалось загрузить «${file.name}»`);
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

  const placeholders = ["СНАРУЖИ", "ПАРНАЯ", "ПРЕДБАННИК", "ПЕЧЬ", "НА ПРИЦЕПЕ"].slice(view.photos.length);
  return (
    <section className="card" aria-label="Фото и документы">
      <h2 style={{ fontSize: "20px" }}>Фото и документы</h2>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: "10px" }} data-testid="photos">
        {view.photos.map((p) => (
          <div key={p.id} style={{ position: "relative" }}>
            <img src={p.url} alt="Фото бани" style={{ width: "100%", height: "100px", objectFit: "cover", borderRadius: "12px" }} />
            <button type="button" onClick={() => void remove(p.id)} aria-label="Удалить фото" style={{ position: "absolute", top: "6px", right: "6px", width: "28px", height: "28px", borderRadius: "50%", border: 0, background: "rgba(255,255,255,.92)", color: "#8a2c2c", fontWeight: 800, cursor: "pointer" }}>
              ✕
            </button>
          </div>
        ))}
        {placeholders.map((t) => (
          <div key={t} className="ph" style={{ height: "100px" }} aria-hidden="true">
            {t}
          </div>
        ))}
        <label style={{ height: "100px", display: "flex", alignItems: "center", justifyContent: "center", borderRadius: "12px", border: "2px dashed #6f6a64", font: "800 12px var(--font-manrope)", letterSpacing: ".1em", color: "#5a4a3c", cursor: "pointer", background: "#ffffff" }}>
          {busy ? "ЗАГРУЗКА…" : "+ ФОТО"}
          <input type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={busy} onChange={(e) => void upload(e.target.files)} aria-label="Добавить фото" style={{ position: "absolute", width: "1px", height: "1px", opacity: 0 }} />
        </label>
      </div>
      <span style={{ fontSize: "14px", color: "#5a4a3c" }}>
        Минимум {MIN_PHOTOS} фото, до {MAX_PHOTOS}. Документы на прицеп (СТС) — для проверки, клиенты их не видят. Фото сверим с другими площадками, чтобы не было дублей.
      </span>
      {error && (
        <p role="alert" style={{ margin: 0, color: "#8a2c2c", fontWeight: 700 }}>
          {error}
        </p>
      )}
    </section>
  );
}
