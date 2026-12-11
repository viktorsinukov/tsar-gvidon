import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { COURSE_ROLES, COURSE_ROLE_TITLE } from "@gvidon/shared";
import { lessonsFor } from "@/server/course";
import { requirePermission } from "@/server/staff";
import { CourseEditor } from "./CourseEditor";

export const metadata: Metadata = { title: "Курс «Как приглашать гостей»" };

/** Маркетинг: тексты мини-курса для владельцев, водителей и банщиков (видят в разделе «Реферальная ссылка»). */
export default async function CoursePage() {
  const staff = await requirePermission(await headers(), "course.view");
  if (!staff) notFound();
  const canEdit = Boolean(await requirePermission(await headers(), "course.edit"));
  const groups = await Promise.all(COURSE_ROLES.map(async (role) => ({ role, title: COURSE_ROLE_TITLE[role], lessons: await lessonsFor(role) })));
  return (
    <>
      <h1 className="font-display mb-2 text-3xl text-navy">Курс «Как приглашать гостей»</h1>
      <p className="mb-6 max-w-3xl text-sm text-ink/70">
        Четыре урока для каждой роли партнёра — в разделе «Реферальная ссылка» их кабинета. Каждая строка текста — отдельный абзац. Не обещайте в уроках больше, чем даёт сайт: 1 000 ₽
        пригласившему после первого завершённого заказа гостя.
      </p>
      <div className="flex flex-col gap-8">
        {groups.map((g) => (
          <section key={g.role} aria-label={g.title} data-testid={`course-${g.role}`}>
            <h2 className="mb-3 text-xl font-semibold text-navy">{g.title}</h2>
            <CourseEditor canEdit={canEdit} lessons={g.lessons.map((l) => ({ id: l.id, position: l.position, title: l.title, body: l.body }))} />
          </section>
        ))}
      </div>
    </>
  );
}
