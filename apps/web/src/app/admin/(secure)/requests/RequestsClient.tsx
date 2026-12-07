"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/components/ui";

/** Ячейки строки заявки: телефон по кнопке (с записью в журнал), статус и заметка. */
export function RequestRowActions({ id, last4, status, note, statuses }: { id: string; last4: string; status: string; note: string; statuses: Record<string, string> }) {
  const router = useRouter();
  const [phone, setPhone] = useState<string | null>(null);
  const [text, setText] = useState(note);
  const [err, setErr] = useState(false);

  async function save(body: Record<string, string>) {
    const r = await api(`/api/admin/requests/${id}`, "PATCH", body);
    setErr(!r.ok);
    router.refresh();
  }

  return (
    <>
      <td className="py-2 pr-3 whitespace-nowrap">
        {phone ? (
          <a href={`tel:${phone}`} className="text-navy underline" data-testid="request-phone">
            {phone}
          </a>
        ) : (
          <button
            type="button"
            className="text-navy underline"
            onClick={async () => {
              const r = await api<{ phone?: string }>(`/api/admin/requests/${id}/reveal`, "POST");
              if (r.ok && r.data.phone) setPhone(r.data.phone);
            }}
          >
            …{last4} показать
          </button>
        )}
      </td>
      <td className="py-2 pr-3">
        <select aria-label="Статус заявки" value={status} onChange={(e) => void save({ status: e.target.value })} className="btn rounded-lg border border-navy/20 px-2">
          {Object.entries(statuses).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <input
          aria-label="Заметка к заявке"
          value={text}
          maxLength={1000}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => text !== note && void save({ note: text })}
          className="btn mt-1 w-full min-w-48 rounded-lg border border-navy/20 px-2"
        />
        {err && <span className="text-xs text-red-800">не сохранилось</span>}
      </td>
    </>
  );
}
