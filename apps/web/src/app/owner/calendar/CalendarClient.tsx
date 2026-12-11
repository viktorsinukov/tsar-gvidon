"use client";

import { HydrationGate } from "@/components/HydrationGate";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "@/components/ui";

interface Block {
  id: string;
  bathId: string;
  kind: "service_order" | "own_order" | "closed" | "external";
  startsAt: string;
  endsAt: string;
  note: string | null;
  awaiting: boolean;
}

type Cell = "platform" | "outside" | "awaiting" | "free";

const CELL: Record<Cell, { bg: string; t: string; border?: string }> = {
  platform: { bg: "#15263b", t: "бронь через платформу" },
  outside: { bg: "#9a5b34", t: "занято вне платформы" },
  awaiting: { bg: "#c9962f", t: "ждёт подтверждения" },
  free: { bg: "#ffffff", t: "свободно", border: "1px solid #e6e0d6" },
};

const KIND_TEXT: Record<Block["kind"], string> = {
  service_order: "Заказ через платформу",
  own_order: "Свой заказ",
  closed: "Закрыто",
  external: "Внешний календарь",
};

const MONTHS = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"];
const MONTHS_LOW = ["январь", "февраль", "март", "апрель", "май", "июнь", "июль", "август", "сентябрь", "октябрь", "ноябрь", "декабрь"];
const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
/** Дата по Москве для момента времени. */
const mskDate = (t: string) => new Date(new Date(t).getTime() + 3 * 3_600_000).toISOString().slice(0, 10);

/**
 * Прототип «5.2 Календарь»: месяц по всем баням (бронь через платформу, занято вне платформы, ждёт подтверждения),
 * «Отметить «занято»» — закрыть даты или свой заказ, список отметок со «Снять».
 */
export function CalendarClient({ baths, initialBath }: { baths: { id: string; title: string }[]; initialBath?: string }) {
  // «Сегодня» по Москве — один раз при открытии, а не при каждой отрисовке
  const [today] = useState(() => new Date(Date.now() + 3 * 3_600_000));
  const [year, setYear] = useState(today.getUTCFullYear());
  const [month, setMonth] = useState(today.getUTCMonth());
  const [blocks, setBlocks] = useState<Block[]>([]);
  const [open, setOpen] = useState(Boolean(initialBath));
  const [form, setForm] = useState({ bathId: initialBath && baths.some((b) => b.id === initialBath) ? initialBath : (baths[0]?.id ?? ""), kind: "closed" as "closed" | "own_order", from: "", to: "", note: "" });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

  const load = useCallback(async () => {
    const r = await api<{ blocks: Block[] }>(`/api/owner/calendar?from=${iso(year, month, 1)}&to=${iso(year, month, days)}`, "GET");
    if (r.ok) setBlocks(r.data.blocks);
  }, [year, month, days]);

  useEffect(() => {
    void load();
  }, [load]);

  const grid = useMemo(() => {
    const map = new Map<string, Cell>();
    const rank: Record<Cell, number> = { free: 0, awaiting: 1, outside: 2, platform: 3 };
    for (const b of blocks) {
      const c: Cell = b.kind === "service_order" ? (b.awaiting ? "awaiting" : "platform") : "outside";
      let t = new Date(b.startsAt).getTime();
      const end = new Date(b.endsAt).getTime();
      while (t < end) {
        const key = `${b.bathId}:${mskDate(new Date(t).toISOString())}`;
        if (rank[c] > rank[map.get(key) ?? "free"]) map.set(key, c);
        t += 86_400_000;
      }
      const last = `${b.bathId}:${mskDate(new Date(end - 1).toISOString())}`;
      if (rank[c] > rank[map.get(last) ?? "free"]) map.set(last, c);
    }
    return map;
  }, [blocks]);

  async function add() {
    setMsg(null);
    if (!form.from || !form.to) return setMsg({ ok: false, text: "Укажите даты." });
    const r = await api<{ error?: string }>("/api/owner/calendar", "POST", form);
    if (!r.ok) return setMsg({ ok: false, text: r.data.error === "overlap" ? "Эти даты уже заняты." : "Проверьте даты: «по» не раньше «с»." });
    setMsg({ ok: true, text: form.kind === "closed" ? "Даты закрыты" : "Свой заказ добавлен" });
    setForm((f) => ({ ...f, note: "" }));
    const [y, m] = form.from.split("-").map(Number) as [number, number];
    if (y !== year || m - 1 !== month) {
      setYear(y);
      setMonth(m - 1);
    } else await load();
  }

  async function remove(id: string) {
    await api(`/api/owner/calendar/${id}`, "DELETE");
    await load();
  }

  const shift = (delta: number) => {
    const m = month + delta;
    setYear(year + Math.floor(m / 12));
    setMonth(((m % 12) + 12) % 12);
  };
  const prev = MONTHS[(month + 11) % 12];
  const next = MONTHS[(month + 1) % 12];
  const own = blocks.filter((b) => b.kind !== "service_order");
  const title = (id: string) => baths.find((b) => b.id === id)?.title ?? "";
  const btn = { minHeight: "44px", padding: "0 18px", borderRadius: "12px", font: "800 14px var(--font-manrope)", cursor: "pointer" } as const;

  return (
    <>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
        <h1 className="ch">
          Календарь · <span data-testid="calendar-month">{`${MONTHS_LOW[month]} ${year}`}</span>
        </h1>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
          <button type="button" aria-label="Предыдущий месяц" onClick={() => shift(-1)} style={{ ...btn, border: "1.5px solid #15263b", background: "#ffffff", color: "#15263b" }}>
            ← {prev}
          </button>
          <button type="button" aria-label="Следующий месяц" onClick={() => shift(1)} style={{ ...btn, border: "1.5px solid #15263b", background: "#ffffff", color: "#15263b" }}>
            {next} →
          </button>
          <button type="button" onClick={() => setOpen((o) => !o)} style={{ ...btn, border: 0, background: "#15263b", color: "#f3e9d8" }}>
            Отметить «занято»
          </button>
        </div>
      </div>

      {open && (
        <form
          className="card"
          style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(180px, 100%), 1fr))", gap: "12px", alignItems: "end" }}
          onSubmit={(e) => {
            e.preventDefault();
            void add();
          }}
          aria-label="Отметить занятые даты"
        >
          <HydrationGate>
            <label className="f">
              БАНЯ
              <select aria-label="Баня" value={form.bathId} onChange={(e) => setForm({ ...form, bathId: e.target.value })}>
                {baths.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.title}
                  </option>
                ))}
              </select>
            </label>
            <label className="f">
              ЧТО ОТМЕТИТЬ
              <select aria-label="Что отметить" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as "closed" | "own_order" })}>
                <option value="closed">Закрыть даты</option>
                <option value="own_order">Свой заказ (вне платформы)</option>
              </select>
            </label>
            <label className="f">
              С
              <input type="date" aria-label="С" value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })} />
            </label>
            <label className="f">
              ПО (ВКЛЮЧИТЕЛЬНО)
              <input type="date" aria-label="По (включительно)" value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })} />
            </label>
            <label className="f">
              ЗАМЕТКА
              <input aria-label="Заметка" value={form.note} maxLength={200} onChange={(e) => setForm({ ...form, note: e.target.value })} />
            </label>
            <button type="submit" className="pbtn dark">
              Добавить
            </button>
            {msg && (
              <p role={msg.ok ? "status" : "alert"} data-testid="calendar-message" style={{ gridColumn: "1 / -1", margin: 0, fontWeight: 700, color: msg.ok ? "#2f5a3a" : "#8a2c2c" }}>
                {msg.text}
              </p>
            )}
          </HydrationGate>
        </form>
      )}

      <section className="card" style={{ gap: "14px" }} aria-label="Занятость бань по дням">
        <div style={{ overflowX: "auto" }}>
          <div style={{ display: "grid", gridTemplateColumns: `180px repeat(${days}, minmax(24px, 1fr))`, gap: "4px", minWidth: `${180 + days * 28}px`, alignItems: "center" }} data-testid="calendar-grid">
            <span />
            {Array.from({ length: days }, (_, i) => {
              const wd = new Date(Date.UTC(year, month, i + 1)).getUTCDay();
              return (
                <span key={i} style={{ textAlign: "center", fontSize: "11px", fontWeight: 700, color: wd === 0 || wd === 6 ? "#7b3f22" : "#5a4a3c" }}>
                  {i + 1}
                </span>
              );
            })}
            {baths.map((b) => (
              <div key={b.id} style={{ display: "contents" }}>
                <span style={{ fontSize: "14px", fontWeight: 700, paddingRight: "8px" }}>{b.title}</span>
                {Array.from({ length: days }, (_, i) => {
                  const date = iso(year, month, i + 1);
                  const c = grid.get(`${b.id}:${date}`) ?? "free";
                  return <span key={date} data-date={date} data-kind={c} title={`${b.title}, ${i + 1}: ${CELL[c].t}`} style={{ height: "34px", borderRadius: "5px", background: CELL[c].bg, border: CELL[c].border ?? 0, boxSizing: "border-box" }} />;
                })}
              </div>
            ))}
          </div>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "18px", fontSize: "14px", color: "#5a4a3c" }}>
          {(["platform", "outside", "awaiting", "free"] as const).map((k) => (
            <span key={k}>
              <span style={{ display: "inline-block", width: "12px", height: "12px", borderRadius: "8px", background: CELL[k].bg, border: CELL[k].border ?? 0, verticalAlign: "-1px" }} /> {CELL[k].t}
            </span>
          ))}
        </div>
      </section>

      <section className="card" aria-label="Отметки за месяц">
        <h2>Отметки за {MONTHS_LOW[month]}</h2>
        {own.length === 0 ? (
          <p className="muted" style={{ margin: 0, fontSize: "14px" }}>
            Отметок «занято» в этом месяце нет.
          </p>
        ) : null}
        <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: "6px", fontSize: "14px" }} data-testid="calendar-blocks">
          {own.map((b) => (
            <li key={b.id} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "10px", padding: "8px 12px", borderRadius: "12px", background: "#ffffff" }}>
              <span className="pill" style={{ background: b.kind === "external" ? "#e6e0d6" : "#f3e9d8", color: "#7b3f22" }}>
                {KIND_TEXT[b.kind]}
              </span>
              <strong>{title(b.bathId)}</strong>
              <span>
                {mskDate(b.startsAt)} — {mskDate(new Date(new Date(b.endsAt).getTime() - 1).toISOString())}
              </span>
              {b.note && <span className="muted">{b.note}</span>}
              {b.kind !== "external" && (
                <button type="button" onClick={() => void remove(b.id)} style={{ marginLeft: "auto", border: 0, background: "transparent", color: "#8a2c2c", textDecoration: "underline", font: "700 14px var(--font-manrope)", cursor: "pointer" }}>
                  Снять
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
