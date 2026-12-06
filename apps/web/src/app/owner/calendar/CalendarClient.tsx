"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api, Button, Field, Input, Notice, Select } from "@/components/ui";

interface Block {
  id: string;
  bathId: string;
  kind: "service_order" | "own_order" | "closed" | "external";
  startsAt: string;
  endsAt: string;
  note: string | null;
}

const KIND: Record<Block["kind"], { label: string; cls: string }> = {
  service_order: { label: "Заказ сервиса", cls: "bg-navy text-paper" },
  own_order: { label: "Свой заказ", cls: "bg-gold text-navy" },
  closed: { label: "Закрыто", cls: "bg-gray-300 text-gray-800" },
  external: { label: "Внешний календарь", cls: "bg-sky-200 text-sky-900" },
};

const MONTHS = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"];
const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
/** Дата по Москве для момента времени. */
const mskDate = (t: string) => new Date(new Date(t).getTime() + 3 * 3_600_000).toISOString().slice(0, 10);

export function CalendarClient({ baths }: { baths: { id: string; title: string }[] }) {
  const today = new Date(Date.now() + 3 * 3_600_000);
  const [year, setYear] = useState(today.getUTCFullYear());
  const [month, setMonth] = useState(today.getUTCMonth());
  const [bathId, setBathId] = useState(baths[0]?.id ?? "");
  const [blocks, setBlocks] = useState<Block[]>([]);
  const [form, setForm] = useState({ kind: "closed" as "closed" | "own_order", from: "", to: "", note: "" });
  const [msg, setMsg] = useState<{ kind: "error" | "success"; text: string } | null>(null);

  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const firstWeekday = (new Date(Date.UTC(year, month, 1)).getUTCDay() + 6) % 7;

  const load = useCallback(async () => {
    const r = await api<{ blocks: Block[] }>(`/api/owner/calendar?from=${iso(year, month, 1)}&to=${iso(year, month, days)}`, "GET");
    if (r.ok) setBlocks(r.data.blocks);
  }, [year, month, days]);

  useEffect(() => {
    void load();
  }, [load]);

  const byDay = useMemo(() => {
    const map = new Map<string, Block>();
    for (const b of blocks.filter((x) => x.bathId === bathId)) {
      let t = new Date(b.startsAt).getTime();
      const end = new Date(b.endsAt).getTime();
      while (t < end) {
        map.set(mskDate(new Date(t).toISOString()), b);
        t += 86_400_000;
      }
    }
    return map;
  }, [blocks, bathId]);

  async function add() {
    setMsg(null);
    if (!form.from || !form.to) return setMsg({ kind: "error", text: "Укажите даты." });
    const r = await api<{ error?: string }>("/api/owner/calendar", "POST", { bathId, ...form });
    if (!r.ok) {
      return setMsg({ kind: "error", text: r.data.error === "overlap" ? "Эти даты уже заняты." : "Проверьте даты: «по» не раньше «с»." });
    }
    setMsg({ kind: "success", text: form.kind === "closed" ? "Даты закрыты" : "Свой заказ добавлен" });
    setForm((f) => ({ ...f, note: "" }));
    // Показываем месяц, в который попала отметка, — иначе она «пропадёт» из вида.
    const [y, m] = form.from.split("-").map(Number) as [number, number];
    if (y !== year || m - 1 !== month) {
      setYear(y);
      setMonth(m - 1);
    } else {
      await load();
    }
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

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end gap-4">
        <div className="min-w-56">
          <Field label="Баня">
            <Select value={bathId} onChange={(e) => setBathId(e.target.value)}>
              {baths.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.title}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" onClick={() => shift(-1)} aria-label="Предыдущий месяц">
            ←
          </Button>
          <span className="min-w-36 text-center font-semibold" data-testid="calendar-month">
            {MONTHS[month]} {year}
          </span>
          <Button variant="secondary" onClick={() => shift(1)} aria-label="Следующий месяц">
            →
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center text-sm" data-testid="calendar-grid">
        {["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"].map((d) => (
          <div key={d} className="py-1 text-ink/60">
            {d}
          </div>
        ))}
        {Array.from({ length: firstWeekday }).map((_, i) => (
          <div key={`e${i}`} />
        ))}
        {Array.from({ length: days }).map((_, i) => {
          const date = iso(year, month, i + 1);
          const b = byDay.get(date);
          return (
            <div key={date} data-date={date} data-kind={b?.kind ?? "free"} title={b ? KIND[b.kind].label : "Свободно"} className={`rounded-lg py-3 ${b ? KIND[b.kind].cls : "bg-emerald-50 text-emerald-900"}`}>
              {i + 1}
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-4 text-xs">
        {Object.values(KIND).map((k) => (
          <span key={k.label} className="flex items-center gap-1">
            <span className={`inline-block size-3 rounded ${k.cls}`} /> {k.label}
          </span>
        ))}
        <span className="flex items-center gap-1">
          <span className="inline-block size-3 rounded bg-emerald-50" /> Свободно
        </span>
      </div>

      <form
        className="grid gap-3 rounded-xl bg-paper p-4 md:grid-cols-5"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <Field label="Что отметить">
          <Select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as "closed" | "own_order" })}>
            <option value="closed">Закрыть даты</option>
            <option value="own_order">Свой заказ</option>
          </Select>
        </Field>
        <Field label="С">
          <Input type="date" value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })} />
        </Field>
        <Field label="По (включительно)">
          <Input type="date" value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })} />
        </Field>
        <Field label="Заметка">
          <Input value={form.note} maxLength={200} onChange={(e) => setForm({ ...form, note: e.target.value })} />
        </Field>
        <Button type="submit" className="self-end">
          Добавить
        </Button>
      </form>
      {msg && (
        <Notice kind={msg.kind} testId="calendar-message">
          {msg.text}
        </Notice>
      )}

      <ul className="flex flex-col gap-2 text-sm" data-testid="calendar-blocks">
        {blocks
          .filter((b) => b.bathId === bathId)
          .map((b) => (
            <li key={b.id} className="flex items-center gap-3 rounded-lg border border-navy/10 px-3 py-2">
              <span className={`rounded px-2 py-0.5 text-xs ${KIND[b.kind].cls}`}>{KIND[b.kind].label}</span>
              <span>
                {mskDate(b.startsAt)} — {mskDate(new Date(new Date(b.endsAt).getTime() - 1).toISOString())}
              </span>
              {b.note && <span className="text-ink/60">{b.note}</span>}
              {b.kind !== "service_order" && b.kind !== "external" && (
                <button type="button" className="btn ml-auto text-red-800 underline" onClick={() => void remove(b.id)}>
                  Снять
                </button>
              )}
            </li>
          ))}
      </ul>
    </div>
  );
}
