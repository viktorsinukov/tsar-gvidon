"use client";

import { useState } from "react";
import { HydrationGate } from "@/components/HydrationGate";
import { api } from "@/components/ui";

interface Lesson {
  id: string;
  position: number;
  title: string;
  body: string;
}

function LessonForm({ lesson, canEdit }: { lesson: Lesson; canEdit: boolean }) {
  const [title, setTitle] = useState(lesson.title);
  const [body, setBody] = useState(lesson.body);
  const [saved, setSaved] = useState(lesson.title);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const r = await api(`/api/admin/course/${lesson.id}`, "PATCH", { title: title.trim(), body: body.trim() });
    setMsg(r.ok ? { ok: true, text: "Сохранено" } : { ok: false, text: "Не сохранилось: заголовок до 80 знаков, текст до 2000." });
    if (r.ok) setSaved(title.trim());
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-2 rounded-xl bg-paper p-4" data-testid="course-lesson-form" data-lesson-id={lesson.id}>
      <HydrationGate disabled={!canEdit}>
        <label className="flex flex-col text-sm">
          Урок {lesson.position}: заголовок
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} className="btn rounded-lg border border-navy/20 px-3" />
        </label>
        <label className="flex flex-col text-sm">
          Текст урока {lesson.position}
          <textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} rows={5} className="rounded-lg border border-navy/20 px-3 py-2" />
        </label>
        {canEdit && (
          <button type="submit" disabled={!title.trim() || !body.trim()} className="btn self-start rounded-lg bg-navy px-4 text-sm font-semibold text-paper disabled:opacity-40">
            Сохранить: {saved}
          </button>
        )}
      </HydrationGate>
      {msg && (
        <span role="status" className={msg.ok ? "text-sm text-green-800" : "text-sm text-red-700"}>
          {msg.text}
        </span>
      )}
    </form>
  );
}

export function CourseEditor({ lessons, canEdit }: { lessons: Lesson[]; canEdit: boolean }) {
  return (
    <div className="flex flex-col gap-3">
      {lessons.map((l) => (
        <LessonForm key={l.id} lesson={l} canEdit={canEdit} />
      ))}
    </div>
  );
}
