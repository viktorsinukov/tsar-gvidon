import { NextResponse } from "next/server";
import { z } from "zod";
import { saveHealth } from "@/server/bathers";
import { noStore, parseJson } from "@/server/http";
import { currentSession } from "@/server/session";

const Yn = z.string().trim().max(60);
const Body = z
  .object({
    guests: z.array(z.object({ name: z.string().trim().min(1).max(40), age: z.string().trim().max(3), heart: Yn, pregnancy: Yn, allergy: Yn, ill: Yn, experience: Yn }).strict()).min(1).max(20),
    /** Отдельное согласие на обработку данных о здоровье — без него анкету не сохраняем. */
    consent: z.literal(true),
  })
  .strict();

/** Анкета здоровья гостей: шифруется, видит только выбранный мастер, удаляется после визита. */
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await currentSession();
  if (!s) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id) || !(await saveHealth(s.userId, id, parsed.data.guests))) return new NextResponse("Not found", { status: 404 });
  return NextResponse.json({ ok: true }, { headers: noStore });
}
