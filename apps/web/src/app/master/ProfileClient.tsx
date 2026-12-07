"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { CITIES } from "@gvidon/shared";
import { api } from "@/components/ui";

const DAYS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const parse = (s: string) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s.trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

export interface MasterForm {
  name: string;
  title: string;
  city: string;
  experienceYears: number;
  about: string;
  services: { title: string; priceFrom: number }[];
  brings: string[];
  days: number[];
  fromMinute: number;
  toMinute: number;
  radiusKm: number;
}

/** Анкета мастера (прототип 10.0): о себе, услуги и цены «от», где и когда, что привожу. */
export function MasterProfileForm({ initial, allBrings }: { initial: MasterForm; allBrings: string[] }) {
  const router = useRouter();
  const [d, setD] = useState(initial);
  const [from, setFrom] = useState(hhmm(initial.fromMinute));
  const [to, setTo] = useState(hhmm(initial.toMinute));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const inp = { height: "44px", boxSizing: "border-box", padding: "0 12px", borderRadius: "10px", border: "1.5px solid #e2e5ea", background: "#ffffff", font: "600 15px var(--font-manrope)", color: "#15263b", letterSpacing: 0, width: "100%" } as const;
  async function save() {
    setMsg(null);
    const f = parse(from);
    const t = parse(to);
    if (f === null || t === null || f >= t) return setMsg({ ok: false, text: "Проверьте часы работы: формат ЧЧ:ММ, «с» раньше «до»." });
    const r = await api<{ error?: string }>("/api/bather/profile", "PATCH", { name: d.name, title: d.title, city: d.city, experienceYears: d.experienceYears, about: d.about, services: d.services.filter((x) => x.title.trim().length >= 2), brings: d.brings, days: d.days, fromMinute: f, toMinute: t, radiusKm: d.radiusKm });
    if (!r.ok) return setMsg({ ok: false, text: r.data.error === "unknown_city" ? "Не нашли такой город — выберите из подсказок." : "Не удалось сохранить анкету." });
    setMsg({ ok: true, text: "Анкета сохранена" });
    router.refresh();
  }
  return (
    <>
      <section className="card" aria-label="О себе">
        <h2>О себе</h2>
        <div className="grid2">
          <label className="f">
            ИМЯ И ФАМИЛИЯ
            <input aria-label="Имя и фамилия" style={inp} value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} />
          </label>
          <label className="f">
            КТО Я
            <input aria-label="Кто я" style={inp} value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} />
          </label>
        </div>
        <div className="grid2">
          <label className="f">
            ГОРОД
            <input aria-label="Город" style={inp} list="master-cities" value={d.city} onChange={(e) => setD({ ...d, city: e.target.value })} />
            <datalist id="master-cities">
              {CITIES.slice(0, 400).map((c) => (
                <option key={`${c.name}-${c.region}`} value={c.name} />
              ))}
            </datalist>
          </label>
          <label className="f">
            ОПЫТ, ЛЕТ
            <input aria-label="Опыт, лет" style={inp} inputMode="numeric" value={d.experienceYears} onChange={(e) => setD({ ...d, experienceYears: Math.max(0, Math.min(60, Number(e.target.value.replace(/\D/g, "")) || 0)) })} />
          </label>
        </div>
        <label className="f">
          РАССКАЗ ДЛЯ КЛИЕНТОВ
          <textarea aria-label="Рассказ для клиентов" rows={4} style={{ ...inp, height: "auto", padding: "10px 12px" }} value={d.about} maxLength={2000} onChange={(e) => setD({ ...d, about: e.target.value })} />
        </label>
      </section>
      <section className="card" aria-label="Услуги и ориентировочные цены">
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "8px" }}>
          <h2>Услуги и ориентировочные цены</h2>
          <span className="muted" style={{ fontSize: "13px" }}>
            Видны клиентам как «от». Точную цену вы называете в каждой заявке сами.
          </span>
        </div>
        {d.services.map((x, i) => (
          <div key={i} style={{ display: "flex", gap: "8px", alignItems: "center" }}>
            <input aria-label={`Услуга ${i + 1}`} style={inp} value={x.title} onChange={(e) => setD({ ...d, services: d.services.map((y, j) => (j === i ? { ...y, title: e.target.value } : y)) })} />
            <input aria-label={`Услуга ${i + 1}: цена от`} style={{ ...inp, width: "130px", textAlign: "right" }} inputMode="numeric" value={x.priceFrom} onChange={(e) => setD({ ...d, services: d.services.map((y, j) => (j === i ? { ...y, priceFrom: Number(e.target.value.replace(/\D/g, "")) || 0 } : y)) })} />
            <span className="muted">₽</span>
          </div>
        ))}
        <button type="button" onClick={() => setD({ ...d, services: [...d.services, { title: "", priceFrom: 0 }] })} style={{ alignSelf: "flex-start", border: 0, padding: 0, background: "transparent", textDecoration: "underline", font: "800 14px var(--font-manrope)", color: "#15263b", cursor: "pointer" }}>
          + Добавить услугу
        </button>
      </section>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(380px, 100%), 1fr))", gap: "16px" }}>
        <section className="card" aria-label="Где и когда работаю">
          <h2>Где и когда работаю</h2>
          <label className="f">
            РАДИУС ВЫЕЗДА, КМ
            <input aria-label="Радиус выезда, км" style={{ ...inp, maxWidth: "160px" }} inputMode="numeric" value={d.radiusKm} onChange={(e) => setD({ ...d, radiusKm: Math.max(5, Math.min(200, Number(e.target.value.replace(/\D/g, "")) || 5)) })} />
          </label>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "4px" }} role="group" aria-label="Дни для заявок">
            {DAYS.map((t, i) => {
              const on = d.days.includes(i + 1);
              return (
                <button key={t} type="button" aria-pressed={on} aria-label={`День ${t}`} onClick={() => setD({ ...d, days: on ? d.days.filter((x) => x !== i + 1) : [...d.days, i + 1] })} style={{ minWidth: "44px", height: "36px", borderRadius: "8px", border: `1.5px solid ${on ? "#15263b" : "#e2e5ea"}`, background: on ? "#15263b" : "#ffffff", color: on ? "#ffffff" : "#15263b", font: "800 13px var(--font-manrope)", cursor: "pointer" }}>
                  {t}
                </button>
              );
            })}
          </div>
          <div className="grid2">
            <label className="f">
              С
              <input aria-label="Работаю с" style={inp} value={from} onChange={(e) => setFrom(e.target.value)} />
            </label>
            <label className="f">
              ДО
              <input aria-label="Работаю до" style={inp} value={to} onChange={(e) => setTo(e.target.value)} />
            </label>
          </div>
        </section>
        <section className="card" aria-label="Что привожу с собой">
          <h2>Что привожу с собой</h2>
          {allBrings.map((b) => (
            <label key={b} className="chk">
              <input type="checkbox" checked={d.brings.includes(b)} onChange={() => setD({ ...d, brings: d.brings.includes(b) ? d.brings.filter((x) => x !== b) : [...d.brings, b] })} /> {b}
            </label>
          ))}
        </section>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "12px" }}>
        <button type="button" className="pbtn dark" onClick={() => void save()}>
          Сохранить анкету
        </button>
        {msg && (
          <span role={msg.ok ? "status" : "alert"} data-testid="master-message" style={{ fontWeight: 700, color: msg.ok ? "#2f5a3a" : "#8a2c2c" }}>
            {msg.text}
          </span>
        )}
      </div>
    </>
  );
}
