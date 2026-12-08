import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@gvidon/db";
import { noStore, parseJson } from "@/server/http";
import { ownedBath, requireOwner } from "@/server/owner";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** Начало суток по Москве (в России нет перехода на летнее время). */
const mskMidnight = (d: string) => new Date(`${d}T00:00:00+03:00`);

/** Занятость всех бань владельца за период (для календаря). */
export async function GET(req: Request) {
  const owner = await requireOwner();
  if (!owner) return NextResponse.json({ error: "forbidden" }, { status: 403, headers: noStore });
  const url = new URL(req.url);
  const from = url.searchParams.get("from") ?? "";
  const to = url.searchParams.get("to") ?? "";
  if (!DATE.test(from) || !DATE.test(to)) return NextResponse.json({ error: "validation_failed" }, { status: 422, headers: noStore });
  const start = mskMidnight(from);
  const end = new Date(mskMidnight(to).getTime() + 86_400_000);
  if (end.getTime() - start.getTime() > 400 * 86_400_000) return NextResponse.json({ error: "range_too_large" }, { status: 422, headers: noStore });
  const blocks = await prisma.calendarBlock.findMany({
    where: { bath: { ownerId: owner.session.userId }, startsAt: { lt: end }, endsAt: { gt: start } },
    orderBy: { startsAt: "asc" },
    select: { id: true, bathId: true, kind: true, startsAt: true, endsAt: true, note: true, orderId: true },
  });
  const ids = blocks.map((b) => b.orderId).filter((x): x is string => !!x);
  const waiting = ids.length ? await prisma.order.findMany({ where: { id: { in: ids }, status: "awaiting_confirmation" }, select: { id: true } }) : [];
  const w = new Set(waiting.map((o) => o.id));
  return NextResponse.json({ blocks: blocks.map((b) => ({ id: b.id, bathId: b.bathId, kind: b.kind, startsAt: b.startsAt, endsAt: b.endsAt, note: b.note, awaiting: b.orderId ? w.has(b.orderId) : false })) }, { headers: noStore });
}

const Body = z
  .object({
    bathId: z.string().uuid(),
    kind: z.enum(["closed", "own_order"]),
    from: z.string().regex(DATE),
    to: z.string().regex(DATE),
    note: z.string().trim().max(200).default(""),
  })
  .strict();

/** Закрыть даты или добавить свой заказ (ТЗ 6.3). Пересечения запрещены базой. */
export async function POST(req: Request) {
  const owner = await requireOwner();
  if (!owner) return NextResponse.json({ error: "forbidden" }, { status: 403, headers: noStore });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const { bathId, kind, from, to, note } = parsed.data;
  if (!(await ownedBath(owner.session.userId, bathId))) return NextResponse.json({ error: "not_found" }, { status: 404, headers: noStore });
  const startsAt = mskMidnight(from);
  const endsAt = new Date(mskMidnight(to).getTime() + 86_400_000);
  if (Number.isNaN(startsAt.getTime()) || endsAt <= startsAt || endsAt.getTime() - startsAt.getTime() > 366 * 86_400_000) {
    return NextResponse.json({ error: "invalid_range" }, { status: 422, headers: noStore });
  }
  try {
    const block = await prisma.calendarBlock.create({ data: { bathId, kind, startsAt, endsAt, note: note || null } });
    return NextResponse.json({ ok: true, id: block.id }, { status: 201, headers: noStore });
  } catch (e) {
    if (e instanceof Error && e.message.includes("calendar_blocks_no_overlap")) {
      return NextResponse.json({ error: "overlap" }, { status: 409, headers: noStore });
    }
    throw e;
  }
}
