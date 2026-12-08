"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, Notice } from "@/components/ui";

/** Загрузка CSV: телефон, имя, город, источник, ссылка (заголовок необязателен, разделитель «,» или «;»). */
export function LeadImport() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "error" | "success"; text: string } | null>(null);
  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-navy/10 bg-white p-4">
      <label className="flex flex-wrap items-center gap-3 text-sm">
        <span className="font-medium">Загрузить базу (CSV):</span>
        <input
          type="file"
          accept=".csv,text/csv"
          aria-label="Файл базы владельцев"
          disabled={busy}
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            setBusy(true);
            setMsg(null);
            const fd = new FormData();
            fd.set("file", f);
            const r = await fetch("/api/admin/leads/import", { method: "POST", body: fd });
            const d = (await r.json().catch(() => ({}))) as { created?: number; skipped?: number; invalid?: number; truncated?: boolean };
            setBusy(false);
            if (!r.ok) return setMsg({ kind: "error", text: "Не удалось загрузить файл (CSV до 2 МБ)." });
            setMsg({ kind: "success", text: `Добавлено: ${d.created ?? 0}, уже были: ${d.skipped ?? 0}, неверных номеров: ${d.invalid ?? 0}${d.truncated ? ". Загружены первые 5 000 строк" : ""}.` });
            e.target.value = "";
            router.refresh();
          }}
        />
      </label>
      <p className="text-xs text-ink/70">Колонки: телефон, имя, город, источник, ссылка. Номера шифруются; уже зарегистрированные на сайте отмечаются сами.</p>
      {msg && (
        <Notice kind={msg.kind} testId="lead-import-message">
          {msg.text}
        </Notice>
      )}
    </div>
  );
}

export function LeadRowActions({ id, last4, status, note, connected, statuses }: { id: string; last4: string; status: string; note: string; connected: boolean; statuses: Record<string, string> }) {
  const router = useRouter();
  const [phone, setPhone] = useState<string | null>(null);
  const [text, setText] = useState(note);
  const [err, setErr] = useState(false);

  async function save(body: Record<string, string>) {
    const r = await api(`/api/admin/leads/${id}`, "PATCH", body);
    setErr(!r.ok);
    router.refresh();
  }

  return (
    <>
      <td className="py-2 pr-3 whitespace-nowrap">
        {phone ? (
          <a href={`tel:${phone}`} className="text-navy underline" data-testid="lead-phone">
            {phone}
          </a>
        ) : (
          <button
            type="button"
            className="text-navy underline disabled:no-underline disabled:opacity-50"
            disabled={status === "do_not_contact"}
            onClick={async () => {
              const r = await api<{ phone?: string }>(`/api/admin/leads/${id}/reveal`, "POST");
              if (r.ok && r.data.phone) setPhone(r.data.phone);
            }}
          >
            …{last4} показать
          </button>
        )}
      </td>
      <td className="py-2 pr-3">
        <select aria-label="Статус" value={status} onChange={(e) => void save({ status: e.target.value })} className="btn rounded-lg border border-navy/20 px-2">
          {Object.entries(statuses).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        {connected && (
          <span className="ml-2 rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-900" data-testid="lead-connected-badge">
            подключён
          </span>
        )}
      </td>
      <td className="py-2">
        <input
          aria-label="Заметка"
          value={text}
          maxLength={1000}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => text !== note && void save({ note: text })}
          className="btn w-full min-w-48 rounded-lg border border-navy/20 px-2"
        />
        {err && <span className="text-xs text-red-800">не сохранилось</span>}
      </td>
    </>
  );
}
