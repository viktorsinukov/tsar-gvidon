import "server-only";
import { prisma } from "@gvidon/db";
import { DEFAULT_LESSONS, courseProgress, type CourseRole } from "@gvidon/shared";

export interface CourseLessonView {
  id: string;
  position: number;
  title: string;
  body: string;
  done: boolean;
}

/** Уроки роли; при первом открытии создаются из текстов по умолчанию (дальше их правит маркетинг). */
export async function lessonsFor(role: CourseRole) {
  const existing = await prisma.courseLesson.findMany({ where: { role }, orderBy: { position: "asc" } });
  if (existing.length) return existing;
  await prisma.courseLesson.createMany({
    data: DEFAULT_LESSONS[role].map((l, i) => ({ role, position: i + 1, title: l.title, body: l.body })),
    skipDuplicates: true,
  });
  return prisma.courseLesson.findMany({ where: { role }, orderBy: { position: "asc" } });
}

/** Курс партнёра с отметками «пройдено» и прогрессом. */
export async function courseFor(userId: string, role: CourseRole) {
  const lessons = await lessonsFor(role);
  const done = new Set((await prisma.courseProgress.findMany({ where: { userId, lessonId: { in: lessons.map((l) => l.id) } }, select: { lessonId: true } })).map((p) => p.lessonId));
  const views: CourseLessonView[] = lessons.map((l) => ({ id: l.id, position: l.position, title: l.title, body: l.body, done: done.has(l.id) }));
  return { lessons: views, progress: courseProgress(done.size, lessons.length) };
}

/** Отметить урок пройденным. Урок должен быть из курса одной из ролей пользователя. */
export async function markLessonDone(userId: string, roles: readonly string[], lessonId: string): Promise<boolean> {
  const lesson = await prisma.courseLesson.findUnique({ where: { id: lessonId }, select: { role: true } });
  if (!lesson || !roles.includes(lesson.role)) return false;
  await prisma.courseProgress.createMany({ data: [{ userId, lessonId }], skipDuplicates: true });
  return true;
}

/** Админка: правка урока. */
export async function updateLesson(staffId: string, lessonId: string, title: string, body: string): Promise<boolean> {
  const r = await prisma.courseLesson.updateMany({ where: { id: lessonId }, data: { title, body, updatedBy: staffId } });
  return r.count > 0;
}
