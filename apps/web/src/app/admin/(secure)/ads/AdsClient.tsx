"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { HydrationGate } from "@/components/HydrationGate";
import { api } from "@/components/ui";

interface Row {
  id: string;
  title: string;
  url: string;
  active: boolean;
  created: string;
  registered: number;
  bonus: string;
}

/** Создать рекламную ссылку и включать/выключать существующие. */
export function AdsClient({ rows, canEdit }: { rows: Row[]; canEdit: boolean }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [err, setErr] = useState(false);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    const r = await api("/api/admin/ads", "POST", { title: title.trim() });
    setErr(!r.ok);
    if (r.ok) {
      setTitle("");
      router.refresh();
    }
  }
  async function toggle(id: string, active: boolean) {
    const r = await api(`/api/admin/ads/${id}`, "PATCH", { active });
    setErr(!r.ok);
    if (r.ok) router.refresh();
  }

  return (
    <div className="flex flex-col gap-6">
      {canEdit && (
        <form onSubmit={create} className="flex flex-wrap items-end gap-2">
          <HydrationGate>
            <label className="flex flex-col text-sm">
              Название кампании
              <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="Например, Директ — Подмосковье, декабрь" className="btn w-80 rounded-lg border border-navy/20 px-3" />
            </label>
            <button type="submit" disabled={title.trim().length < 3} className="btn rounded-lg bg-navy px-4 text-sm font-semibold text-paper disabled:opacity-40">
              Создать ссылку
            </button>
          </HydrationGate>
        </form>
      )}
      {err && <p className="text-sm text-red-700">Не получилось — обновите страницу.</p>}
      {rows.length === 0 ? (
        <p className="text-ink/70" data-testid="ads-empty">
          Рекламных ссылок пока нет.
        </p>
      ) : (
        <table className="w-full text-sm" data-testid="ads-table">
          <thead>
            <tr className="text-left text-ink/60">
              <th className="py-2">Кампания</th>
              <th>Ссылка</th>
              <th>Зарегистрировались</th>
              <th>Бонусов</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-navy/10" data-testid="ads-row">
                <td className="py-2">
                  <b>{r.title}</b>
                  <div className="text-ink/60">с {r.created}</div>
                </td>
                <td className="font-mono" data-testid="ad-url">
                  {r.url}
                </td>
                <td>{r.registered}</td>
                <td>{r.bonus}</td>
                <td className="text-right">
                  {canEdit && (
                    <button type="button" onClick={() => void toggle(r.id, !r.active)} className="btn rounded-lg border border-navy px-3 font-semibold">
                      {r.active ? `Выключить: ${r.title}` : `Включить: ${r.title}`}
                    </button>
                  )}
                  {!canEdit && (r.active ? "работает" : "выключена")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
