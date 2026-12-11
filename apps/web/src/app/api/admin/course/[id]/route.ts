import { NextResponse } from "next/server";
import { z } from "zod";
import { updateLesson } from "@/server/course";
import { clientIp, hashIp } from "@/server/crypto";
import { noStore, parseJson } from "@/server/http";
import { audit, requirePermission } from "@/server/staff";

const Body = z.object({ title: z.string().trim().min(1).max(80), body: z.string().trim().min(1).max(2000) }).strict();

/** Маркетинг: правка урока курса «Как приглашать гостей». */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const staff = await requirePermission(req.headers, "course.edit");
  if (!staff) return new NextResponse("Not found", { status: 404 });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse("Not found", { status: 404 });
  if (!(await updateLesson(staff.session.userId, id, parsed.data.title, parsed.data.body))) return new NextResponse("Not found", { status: 404 });
  await audit(staff.session.userId, "admin.course.edit", hashIp(clientIp(req.headers)), { title: parsed.data.title }, { type: "course_lesson", id });
  return NextResponse.json({ ok: true }, { headers: noStore });
}
