"use client";

import { HydrationGate } from "@/components/HydrationGate";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CITIES } from "@gvidon/shared";
import { api } from "@/components/ui";

/** Анкета банщика: имя, город и радиус выезда, опыт, о себе, правила. */
export function BatherOnboardForm() {
  const router = useRouter();
  const [d, setD] = useState({ name: "", city: "", radiusKm: "40", experienceYears: "3", about: "" });
  const [rules, setRules] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const inp = { height: "44px", boxSizing: "border-box", padding: "0 12px", borderRadius: "12px", border: "1.5px solid #e6e0d6", background: "#ffffff", font: "600 16px var(--font-manrope)", color: "#15263b", letterSpacing: 0, width: "100%" } as const;
  return (
    <form
      className="card"
      style={{ maxWidth: "640px" }}
      onSubmit={async (e) => {
        e.preventDefault();
        setErr(null);
        if (!rules) return setErr("Нужно принять правила для банщиков.");
        const r = await api<{ error?: string }>("/api/bather/onboard", "POST", { name: d.name, city: d.city, radiusKm: Number(d.radiusKm) || 40, experienceYears: Number(d.experienceYears) || 0, about: d.about, rules: true });
        if (!r.ok) return setErr(r.data.error === "unknown_city" ? "Не нашли такой город — выберите из подсказок." : "Не удалось сохранить. Проверьте данные.");
        router.replace("/master");
        router.refresh();
      }}
    >
      <HydrationGate>
        <label className="f">
          ИМЯ И ФАМИЛИЯ
          <input aria-label="Имя и фамилия" style={inp} value={d.name} maxLength={80} onChange={(e) => setD({ ...d, name: e.target.value })} required />
        </label>
        <div className="grid2">
          <label className="f">
            ГОРОД, ОТКУДА ВЫЕЗЖАЕТЕ
            <input aria-label="Город" style={inp} list="bather-cities" value={d.city} maxLength={80} onChange={(e) => setD({ ...d, city: e.target.value })} required />
            <datalist id="bather-cities">
              {CITIES.slice(0, 400).map((c) => (
                <option key={`${c.name}-${c.region}`} value={c.name} />
              ))}
            </datalist>
          </label>
          <label className="f">
            РАДИУС ВЫЕЗДА, КМ
            <input aria-label="Радиус выезда, км" style={inp} inputMode="numeric" value={d.radiusKm} onChange={(e) => setD({ ...d, radiusKm: e.target.value })} />
          </label>
        </div>
        <label className="f">
          ОПЫТ, ЛЕТ
          <input aria-label="Опыт, лет" style={{ ...inp, maxWidth: "200px" }} inputMode="numeric" value={d.experienceYears} onChange={(e) => setD({ ...d, experienceYears: e.target.value })} />
        </label>
        <label className="f">
          РАССКАЗ ДЛЯ КЛИЕНТОВ
          <textarea aria-label="Рассказ для клиентов" rows={4} style={{ ...inp, height: "auto", padding: "10px 12px" }} value={d.about} maxLength={2000} onChange={(e) => setD({ ...d, about: e.target.value })} placeholder="Парю 7 лет, учился в школе парения. Классика с дубом и берёзой, медовые и солевые программы." />
        </label>
        <label className="chk">
          <input type="checkbox" checked={rules} onChange={(e) => setRules(e.target.checked)} /> Принимаю правила: подтвердил выезд и не приехал — штраф и блокировка заявок; контакты клиента — только за 3 часа до визита, оплата только через сервис.
        </label>
        <button type="submit" className="pbtn dark" style={{ alignSelf: "flex-start" }}>
          Стать банщиком
        </button>
        {err && (
          <p role="alert" style={{ margin: 0, color: "#8a2c2c", fontWeight: 700 }}>
            {err}
          </p>
        )}
      </HydrationGate>
    </form>
  );
}
