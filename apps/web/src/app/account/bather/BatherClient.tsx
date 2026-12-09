"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/components/ui";

export interface Guest {
  name: string;
  age: string;
  heart: string;
  pregnancy: string;
  allergy: string;
  ill: string;
  experience: string;
}

const COLS: [keyof Guest, string][] = [
  ["name", "Гость"],
  ["age", "Возраст"],
  ["heart", "Сердце, давление"],
  ["pregnancy", "Беременность"],
  ["allergy", "Аллергия"],
  ["ill", "Сейчас болеет"],
  ["experience", "Опыт"],
];
const blank = (i: number): Guest => ({ name: `Гость ${i + 1}`, age: "", heart: "нет", pregnancy: "—", allergy: "нет", ill: "нет", experience: "иногда" });

/** Анкета здоровья гостей (прототип 7.2): шифруется, видит только выбранный мастер, удаляется после визита. */
export function HealthForm({ requestId, guests, count, editable }: { requestId: string; guests: Guest[]; count: number; editable: boolean }) {
  const router = useRouter();
  const [edit, setEdit] = useState(guests.length === 0 && editable);
  const [rows, setRows] = useState<Guest[]>(guests.length ? guests : Array.from({ length: Math.max(1, count) }, (_, i) => blank(i)));
  const [consent, setConsent] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const cell = { padding: "8px 10px", borderBottom: "1px solid #e6e0d6", fontSize: "14px", textAlign: "left" } as const;
  async function save() {
    setErr(null);
    if (!consent) return setErr("Отметьте согласие на обработку данных о здоровье.");
    const r = await api(`/api/account/bather/requests/${requestId}/health`, "PUT", { guests: rows, consent: true });
    if (!r.ok) return setErr("Не получилось сохранить анкету.");
    setEdit(false);
    router.refresh();
  }
  return (
    <section style={{ display: "flex", flexDirection: "column", gap: "10px", padding: "20px", borderRadius: "12px", background: "#fbebeb", border: "1.5px dashed #e4a5a5" }} aria-label="Анкета здоровья гостей" data-testid="health">
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "8px" }}>
        <h2 style={{ margin: 0, fontSize: "20px", fontWeight: 800 }}>Анкета здоровья гостей</h2>
        <span className="pill bad">черновик · вопросы утверждаются с врачом и юристом</span>
      </div>
      <span style={{ fontSize: "14px", color: "#5a4a3c" }}>Видит только мастер, который берёт заказ, — чтобы подобрать парение. Хранится отдельно, зашифрованной, с вашего согласия, и удаляется после визита.</span>
      <div style={{ overflowX: "auto", background: "#ffffff", borderRadius: "12px" }}>
        <table style={{ width: "100%", minWidth: "720px", borderCollapse: "collapse" }}>
          <thead>
            <tr>
              {COLS.map(([, t]) => (
                <th key={t} style={{ ...cell, font: "800 11px var(--font-manrope)", letterSpacing: ".1em", color: "#5a4a3c" }}>
                  {t.toUpperCase()}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((g, i) => (
              <tr key={i}>
                {COLS.map(([k]) => (
                  <td key={k} style={cell}>
                    {edit ? (
                      <input aria-label={`${COLS.find((c) => c[0] === k)?.[1]}: гость ${i + 1}`} value={g[k]} maxLength={k === "age" ? 3 : 60} onChange={(e) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, [k]: e.target.value } : r)))} style={{ width: "100%", minWidth: k === "age" ? "50px" : "90px", height: "34px", padding: "0 8px", borderRadius: "8px", border: "1.5px solid #e6e0d6", font: "600 14px var(--font-manrope)" }} />
                    ) : k === "heart" && g.heart && g.heart !== "нет" ? (
                      <span className="pill wait">{g.heart}</span>
                    ) : (
                      g[k] || "—"
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {edit ? (
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "10px" }}>
          <label className="chk" style={{ flex: "1 1 320px" }}>
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> Согласен на обработку данных о здоровье гостей для подбора парения — они удалятся после визита
          </label>
          <button type="button" className="pbtn dark" onClick={() => void save()}>
            Сохранить анкету
          </button>
          {err && (
            <span role="alert" style={{ color: "#8a2c2c", fontWeight: 700 }}>
              {err}
            </span>
          )}
        </div>
      ) : (
        editable && (
          <button type="button" onClick={() => setEdit(true)} style={{ alignSelf: "flex-start", border: 0, padding: 0, background: "transparent", textDecoration: "underline", font: "800 14px var(--font-manrope)", color: "#15263b", cursor: "pointer" }}>
            Изменить анкету
          </button>
        )
      )}
    </section>
  );
}

/** Кнопки предложения мастера: выбрать и оплатить (тестовый режим), написать в чат, отклонить. */
export function OfferActions({ requestId, offerId, batherId, price, name, state }: { requestId: string; offerId: string; batherId: string; price: string; name: string; state: "pending" | "accepted" | "rejected" | "closed" }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function act(body: Record<string, unknown>) {
    setBusy(true);
    const r = await api<{ confirmationUrl?: string | null }>(`/api/account/bather/offers/${offerId}`, "POST", body);
    // ЮKassa: страница оплаты; после неё — снова страница заказа
    if (r.ok && r.data.confirmationUrl) {
      window.location.assign(r.data.confirmationUrl);
      return;
    }
    setBusy(false);
    if (!r.ok) return setErr("Не получилось — обновите страницу.");
    router.refresh();
  }
  async function chat() {
    const r = await api<{ threadId?: string }>(`/api/account/bather/requests/${requestId}/chat`, "POST", { batherId });
    if (r.ok && r.data.threadId) router.push(`/account/chats?t=${r.data.threadId}`);
  }
  if (state === "accepted")
    return (
      <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
        <span className="pill ok" style={{ minHeight: "28px", display: "inline-flex", alignItems: "center" }}>
          ✓ Выбран и оплачен
        </span>
        <button type="button" className="pbtn line" onClick={() => void chat()} aria-label={`Написать мастеру: ${name}`}>
          Написать
        </button>
      </div>
    );
  if (state !== "pending") return <span className="muted">{state === "rejected" ? "Предложение отклонено" : "Заявка закрыта"}</span>;
  return (
    <>
      {asking ? (
        <div style={{ display: "flex", flexDirection: "column", gap: "8px", padding: "12px", borderRadius: "12px", background: "#ffffff", border: "1.5px solid #15263b" }} data-testid="bather-confirm">
          <span style={{ fontSize: "14px" }}>Оплата {price} — тестовый режим: деньги не списываются. Остальные предложения закроются.</span>
          <div style={{ display: "flex", gap: "8px" }}>
            <button type="button" className="pbtn" disabled={busy} onClick={() => void act({ action: "accept", method: "card", consent: true })}>
              Оплатить {price}
            </button>
            <button type="button" className="pbtn line" onClick={() => setAsking(false)}>
              Отмена
            </button>
          </div>
        </div>
      ) : (
        <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
          <button type="button" className="pbtn" style={{ flex: "2 1 200px", minHeight: "48px" }} onClick={() => setAsking(true)} aria-label={`Выбрать и оплатить: ${name}`}>
            Выбрать и оплатить {price}
          </button>
          <button type="button" className="pbtn line" style={{ flex: "1 1 100px" }} onClick={() => void chat()} aria-label={`Написать мастеру: ${name}`}>
            Написать
          </button>
          <button type="button" className="pbtn line" style={{ flex: "1 1 100px", borderColor: "#e6e0d6", fontSize: "14px" }} disabled={busy} onClick={() => void act({ action: "reject" })} aria-label={`Отклонить: ${name}`}>
            Отклонить
          </button>
        </div>
      )}
      {err && <span style={{ color: "#8a2c2c", fontWeight: 700 }}>{err}</span>}
    </>
  );
}

/** «Отменить выбор» мастера (раньше чем за сутки — деньги вернутся) и отзыв о мастере после парения. */
export function ChoiceActions({ requestId, offerId, done, reviewed }: { requestId: string; offerId: string; done: boolean; reviewed: boolean }) {
  const router = useRouter();
  const [rating, setRating] = useState(5);
  const [text, setText] = useState("");
  const [err, setErr] = useState<string | null>(null);
  if (done) {
    if (reviewed) return null;
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: "8px" }} data-testid="bather-review-form">
        <div role="radiogroup" aria-label="Оценка мастера" style={{ display: "flex", gap: "4px" }}>
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`Мастеру ${n} из 5`} onClick={() => setRating(n)} style={{ border: 0, background: "transparent", fontSize: "24px", color: n <= rating ? "#c9962f" : "#6f6a64", cursor: "pointer" }}>
              ★
            </button>
          ))}
        </div>
        <textarea aria-label="Отзыв о мастере" rows={2} value={text} maxLength={2000} onChange={(e) => setText(e.target.value)} style={{ padding: "10px", borderRadius: "12px", border: "1.5px solid #e6e0d6", font: "500 14px var(--font-manrope)" }} />
        <button
          type="button"
          className="pbtn dark"
          style={{ alignSelf: "flex-start" }}
          onClick={async () => {
            const r = await api(`/api/account/bather/offers/${offerId}/review`, "POST", { rating, text });
            if (!r.ok) return setErr("Не получилось отправить отзыв.");
            router.refresh();
          }}
        >
          Оставить отзыв мастеру
        </button>
        {err && <span style={{ color: "#8a2c2c" }}>{err}</span>}
      </div>
    );
  }
  return (
    <>
      <button
        type="button"
        onClick={async () => {
          const r = await api<{ error?: string }>(`/api/account/bather/requests/${requestId}/cancel`, "POST");
          if (!r.ok) return setErr(r.data.error === "closed" ? "Меньше чем за сутки до парения выбор не отменить — напишите мастеру в чат." : "Не получилось отменить.");
          router.refresh();
        }}
        style={{ border: 0, padding: 0, background: "transparent", textDecoration: "underline", font: "800 14px var(--font-manrope)", color: "#8a2c2c", cursor: "pointer", alignSelf: "flex-start" }}
      >
        Отменить выбор
      </button>
      {err && <span style={{ color: "#8a2c2c" }}>{err}</span>}
    </>
  );
}
