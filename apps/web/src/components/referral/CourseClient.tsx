"use client";

import { useState } from "react";
import { HydrationGate } from "@/components/HydrationGate";
import { api } from "@/components/ui";

interface LessonView {
  id: string;
  position: number;
  title: string;
  body: string;
  done: boolean;
}

/** Мини-курс «Как приглашать гостей»: уроки с отметкой «пройдено» и полосой прогресса. */
export function CourseClient({ lessons: initial }: { lessons: LessonView[] }) {
  const [lessons, setLessons] = useState(initial);
  const [err, setErr] = useState(false);
  const done = lessons.filter((l) => l.done).length;
  const percent = lessons.length ? Math.round((done / lessons.length) * 100) : 0;

  async function markDone(id: string) {
    const r = await api(`/api/course/${id}`, "POST", {});
    setErr(!r.ok);
    if (r.ok) setLessons((prev) => prev.map((l) => (l.id === id ? { ...l, done: true } : l)));
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
        <div role="progressbar" aria-label="Пройдено уроков" aria-valuemin={0} aria-valuemax={lessons.length} aria-valuenow={done} style={{ flex: 1, height: "8px", borderRadius: "999px", background: "#e8e0d4", overflow: "hidden" }}>
          <div style={{ width: `${percent}%`, height: "100%", background: "#c9962f" }} />
        </div>
        <span style={{ fontSize: "14px", fontWeight: 800 }} data-testid="course-progress">
          Пройдено {done} из {lessons.length}
        </span>
      </div>
      {done === lessons.length && lessons.length > 0 && (
        <p style={{ margin: 0, fontSize: "14px", color: "#2f6b3a", fontWeight: 700 }} data-testid="course-finished">
          Курс пройден — теперь вы знаете, как приглашать гостей.
        </p>
      )}
      {lessons.map((l) => (
        <details key={l.id} data-testid="course-lesson" style={{ padding: "12px 14px", borderRadius: "12px", background: "#f6f3ee" }}>
          <summary style={{ cursor: "pointer", fontWeight: 800, fontSize: "15px", minHeight: "24px" }}>
            {l.done ? "✓ " : `${l.position}. `}
            {l.title}
          </summary>
          <div style={{ display: "flex", flexDirection: "column", gap: "6px", marginTop: "8px", fontSize: "14px", lineHeight: "20px" }}>
            {l.body.split("\n").map((p, i) => (
              <p key={i} style={{ margin: 0 }}>
                {p}
              </p>
            ))}
            {!l.done && (
              <HydrationGate>
                <button type="button" className="pbtn line" style={{ alignSelf: "flex-start", minHeight: "44px" }} onClick={() => markDone(l.id)}>
                  Урок пройден: {l.title}
                </button>
              </HydrationGate>
            )}
          </div>
        </details>
      ))}
      {err && <p style={{ margin: 0, fontSize: "14px", color: "#8a2c2c" }}>Не получилось сохранить — обновите страницу.</p>}
    </div>
  );
}
