"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/components/ui";

/** Действия закупок по одной позиции: дата поставки и «доставлено на стоянку». */
export function BrandRowActions({ id, title, status }: { id: string; title: string; status: string }) {
  const router = useRouter();
  const [date, setDate] = useState("");
  const [tags, setTags] = useState("");
  const [err, setErr] = useState(false);
  async function send(body: Record<string, unknown>) {
    const r = await api(`/api/admin/brand/${id}`, "PATCH", body);
    setErr(!r.ok);
    if (r.ok) router.refresh();
  }
  const tagList = tags
    .split(/[\s,]+/)
    .map((t) => t.trim())
    .filter(Boolean);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <input type="date" aria-label={`Дата поставки: ${title}`} value={date} onChange={(e) => setDate(e.target.value)} className="btn rounded-lg border border-navy/20 px-2" />
      <button type="button" disabled={!date} onClick={() => void send({ status: "awaiting", arrivesOn: date })} className="btn rounded-lg border border-navy px-3 text-sm font-semibold disabled:opacity-40">
        Назначить поставку
      </button>
      {status === "awaiting" && (
        <>
          <input aria-label={`Номера бирок: ${title}`} placeholder="Номера бирок" value={tags} onChange={(e) => setTags(e.target.value)} className="btn rounded-lg border border-navy/20 px-2" />
          <button type="button" onClick={() => void send({ status: "arrived", tags: tagList })} className="btn rounded-lg bg-navy px-3 text-sm font-semibold text-paper">
            Доставлено на стоянку
          </button>
        </>
      )}
      {err && <span className="text-sm text-red-700">Не получилось — обновите страницу.</span>}
    </div>
  );
}
