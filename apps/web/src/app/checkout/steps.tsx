"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { rub } from "@/lib/format";

/** Адрес следующего шага с комментарием владельцу (параметр «c»). */
function nextHref(base: string, comment: string): string {
  const [path, query = ""] = base.split("?");
  const p = new URLSearchParams(query);
  if (comment.trim()) p.set("c", comment.trim().slice(0, 1000));
  else p.delete("c");
  return `${path}?${p.toString()}`;
}

/** Шаг 1: комментарий владельцу и «Дальше». */
export function StepOneNext({ nextBase, initialComment, loggedIn }: { nextBase: string; initialComment: string; loggedIn: boolean }) {
  const router = useRouter();
  const [comment, setComment] = useState(initialComment);
  return (
    <>
      <label className="lbl">
        КОММЕНТАРИЙ ВЛАДЕЛЬЦУ
        <textarea
          aria-label="Пожелания владельцу"
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          maxLength={1000}
          rows={3}
          placeholder="Заезд со стороны озера, ворота зелёные."
          style={{ minHeight: "72px", padding: "10px 14px", borderRadius: "12px", border: "1.5px solid #e6e0d6", background: "#ffffff", font: "500 16px var(--font-manrope)", color: "#15263b", letterSpacing: "normal", resize: "vertical" }}
        />
      </label>
      <div>
        <button type="button" className="pbtn" onClick={() => router.push(nextHref(nextBase, comment))}>
          {loggedIn ? "Дальше — оплата" : "Дальше — вход по SMS"}
        </button>
      </div>
    </>
  );
}

const ERRORS: Record<string, string> = {
  dates_taken: "Эти даты только что заняли. Выберите другое время.",
  lead_time: "Доставка — не раньше чем через 3 часа.",
  out_of_zone: "Адрес вне зоны доставки этой бани.",
  own_bath: "Это ваша баня.",
  too_many_pending: "У вас уже 5 заявок ждут подтверждения.",
  outside_windows: "Владелец не возит в это время.",
  bad_payment: "Оплата не прошла: проверьте бонусы и сертификат.",
  brand_taken: "Фирменную вещь на эти даты уже забрал другой клиент. Уберите её из заказа.",
  payment_unavailable: "Платёжный сервис сейчас не отвечает. Даты свободны — попробуйте ещё раз через минуту.",
};

const PAYS = [
  ["card", "Карта", "Мир, Visa, MC"],
  ["sbp", "СБП", "через банк"],
  ["invoice", "Счёт юрлицу", "для компаний"],
] as const;

/** Шаг 3: способ оплаты, бонусы, согласие и «Оплатить». */
export function PayStep({ payload, total, bonusBalance, backHref, certs, marketing = { consented: true, bonus: 0 } }: { payload: Record<string, unknown>; total: number; bonusBalance: number; backHref: string; certs: { id: string; code: string; balance: number }[]; marketing?: { consented: boolean; bonus: number } }) {
  const router = useRouter();
  const [method, setMethod] = useState<(typeof PAYS)[number][0] | "certificate">(certs.length ? "certificate" : "card");
  const [certId, setCertId] = useState<string | null>(certs[0]?.id ?? null);
  const [bonus, setBonus] = useState(false);
  const [consent, setConsent] = useState(false);
  // Согласие на рекламу — отдельная пустая галочка, клиент ставит её сам (38-ФЗ ст. 18)
  const [ads, setAds] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bonusUse = bonus ? Math.min(bonusBalance, total) : 0;
  const cert = certs.find((c) => c.id === certId) ?? null;
  const certUse = method === "certificate" && cert ? Math.min(cert.balance, total - bonusUse) : 0;
  const pay = total - bonusUse - certUse;

  async function submit() {
    setBusy(true);
    setError(null);
    const r = await fetch("/api/checkout", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...payload, method, useBonus: bonus, consent, marketing: ads, certId: method === "certificate" ? certId : null }) });
    const d = (await r.json().catch(() => ({}))) as { groupId?: string; error?: string; confirmationUrl?: string | null };
    if (!r.ok || !d.groupId) {
      setBusy(false);
      return setError(ERRORS[d.error ?? ""] ?? "Не удалось оформить заказ.");
    }
    // ЮKassa: страница оплаты банка; после неё ЮKassa вернёт клиента на «Заказ оформлен»
    if (d.confirmationUrl) {
      window.location.assign(d.confirmationUrl);
      return;
    }
    setBusy(false);
    router.replace(`/checkout/done?g=${d.groupId}`);
  }

  return (
    <>
      <section className="card">
        <h2 className="h2">Способ оплаты</h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: "10px" }} role="radiogroup" aria-label="Способ оплаты">
          {[...PAYS.slice(0, 2), ...(certs.length ? ([["certificate", "Сертификат", "«Царь Гвидон»"]] as const) : []), PAYS[2]].map(([id, name, note]) => (
            <button key={id} type="button" role="radio" aria-checked={method === id} onClick={() => setMethod(id)} style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: "2px", padding: "14px", borderRadius: "12px", border: `2px solid ${method === id ? "#c9962f" : "#e6e0d6"}`, background: "#ffffff", font: "800 16px var(--font-manrope)", color: "#15263b", cursor: "pointer", textAlign: "left" }}>
              {name}
              <span style={{ fontSize: "12px", fontWeight: 500, color: "#5a4a3c" }}>{note}</span>
            </button>
          ))}
        </div>
        {method === "certificate" && cert && (
          <div style={{ display: "flex", flexDirection: "column", gap: "6px", padding: "14px", borderRadius: "12px", background: "#ffffff", border: "1.5px solid #c9962f" }} data-testid="cert-pay">
            {certs.length > 1 ? (
              <select aria-label="Сертификат" value={certId ?? ""} onChange={(e) => setCertId(e.target.value)} style={{ minHeight: "44px", borderRadius: "8px", border: "1.5px solid #e6e0d6", font: "700 14px var(--font-manrope)" }}>
                {certs.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} · остаток {rub(c.balance)}
                  </option>
                ))}
              </select>
            ) : (
              <strong>
                Сертификат {cert.code} · остаток {rub(cert.balance)}
              </strong>
            )}
            <div className="row">
              <span>Спишем с сертификата</span>
              <strong>−{rub(certUse)}</strong>
            </div>
            <div className="row">
              <span>{pay > 0 ? "Доплатить картой" : "Доплата не нужна"}</span>
              <strong>{rub(pay)}</strong>
            </div>
            <div className="row">
              <span>Останется на сертификате</span>
              <strong>{rub(cert.balance - certUse)}</strong>
            </div>
          </div>
        )}
        {bonusBalance > 0 && (
          <button
            type="button"
            role="switch"
            aria-checked={bonus}
            onClick={() => setBonus((b) => !b)}
            style={{ display: "flex", alignItems: "center", gap: "12px", padding: "14px", borderRadius: "12px", border: `2px solid ${bonus ? "#3e6a4a" : "#e6e0d6"}`, background: bonus ? "#e5f4e4" : "#ffffff", font: "700 14px var(--font-manrope)", color: "#15263b", cursor: "pointer", textAlign: "left" }}
          >
            <span style={{ position: "relative", flex: "none", width: "44px", height: "26px", borderRadius: "13px", background: bonus ? "#3e6a4a" : "#6f6a64" }}>
              <span style={{ position: "absolute", top: "3px", left: bonus ? "21px" : "3px", width: "20px", height: "20px", borderRadius: "50%", background: "#fff" }} />
            </span>
            <span style={{ display: "flex", flexDirection: "column" }}>
              🎁 Списать бонусы — {rub(Math.min(bonusBalance, total))}
              <span style={{ fontSize: "12px", fontWeight: 500, color: "#5a4a3c" }}>на балансе {rub(bonusBalance)} · бонусы за друзей, вывести нельзя — только оплатить заказ</span>
            </span>
          </button>
        )}
        <span style={{ fontSize: "14px", color: "#5a4a3c" }}>
          Другой сертификат? Введите код в разделе <a href="/account/certificates">мои сертификаты</a>. Залог всегда замораживаем на карте.
        </span>
      </section>
      <label style={{ display: "flex", gap: "10px", alignItems: "flex-start", fontSize: "14px", lineHeight: "20px" }}>
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} style={{ width: "20px", height: "20px", accentColor: "#15263b", marginTop: "1px" }} />
        <span>
          Согласен с <a href="/legal/offer-client">офертой</a>, правилами залога и этой бани
        </span>
      </label>
      {!marketing.consented && (
        <label style={{ display: "flex", gap: "10px", alignItems: "flex-start", fontSize: "14px", lineHeight: "20px" }} data-testid="marketing-consent">
          <input type="checkbox" checked={ads} onChange={(e) => setAds(e.target.checked)} style={{ width: "20px", height: "20px", accentColor: "#15263b", marginTop: "1px" }} />
          <span>
            Присылать акции и напоминания по SMS и почте{marketing.bonus > 0 ? <strong> — +{rub(marketing.bonus)} бонусами на следующий заказ</strong> : null}. Необязательно, отписаться можно в профиле в любой момент
          </span>
        </label>
      )}
      {error && (
        <p role="alert" data-testid="form-error" style={{ margin: 0, padding: "10px 14px", borderRadius: "12px", background: "#fbebeb", color: "#8a2c2c", fontWeight: 600 }}>
          {error}
        </p>
      )}
      <div style={{ display: "flex", gap: "12px", flexWrap: "wrap" }}>
        <a href={backHref} className="ghost" style={{ display: "inline-flex", alignItems: "center", textDecoration: "none" }}>
          Назад
        </a>
        <button type="button" className="pbtn" disabled={!consent || busy} onClick={() => void submit()} style={{ opacity: !consent || busy ? 0.6 : 1 }}>
          Оплатить {rub(pay)}
        </button>
      </div>
    </>
  );
}
