-- Мини-курс «Как приглашать гостей» для владельцев, водителей и банщиков (ТЗ, раздел 9).
-- Уроки создаёт сайт из текстов по умолчанию при первом открытии; дальше их правит маркетинг в админке.

CREATE TABLE "course_lessons" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "role" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "updated_by" UUID,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "course_lessons_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "course_lessons_role_known" CHECK ("role" IN ('owner', 'driver', 'bather')),
    CONSTRAINT "course_lessons_text_size" CHECK (char_length("title") BETWEEN 1 AND 80 AND char_length("body") BETWEEN 1 AND 2000)
);

CREATE UNIQUE INDEX "course_lessons_role_position_key" ON "course_lessons"("role", "position");

CREATE TABLE "course_progress" (
    "user_id" UUID NOT NULL,
    "lesson_id" UUID NOT NULL,
    "done_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "course_progress_pkey" PRIMARY KEY ("user_id", "lesson_id")
);

CREATE INDEX "course_progress_lesson_id_idx" ON "course_progress"("lesson_id");

ALTER TABLE "course_progress" ADD CONSTRAINT "course_progress_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "course_progress" ADD CONSTRAINT "course_progress_lesson_id_fkey" FOREIGN KEY ("lesson_id") REFERENCES "course_lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
