import { NextResponse } from "next/server";
import { markLessonDone } from "@/server/course";
import { noStore } from "@/server/http";
import { currentSession } from "@/server/session";

/** Партнёр отметил урок курса «Как приглашать гостей» пройденным. */
export async function POST(_req: Request, { params }: { params: Promise<{ lessonId: string }> }) {
  const s = await currentSession();
  if (!s) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  const { lessonId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(lessonId)) return new NextResponse("Not found", { status: 404 });
  if (!(await markLessonDone(s.userId, s.roles, lessonId))) return new NextResponse("Not found", { status: 404 });
  return NextResponse.json({ ok: true }, { headers: noStore });
}
