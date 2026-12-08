import { NextResponse } from "next/server";
import { prisma } from "@gvidon/db";
import { KIND_LABELS, statement } from "@/server/ledger";
import { noStore } from "@/server/http";
import { currentSession } from "@/server/session";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const csv = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;

/** «Скачать акт сверки»: все начисления и удержания за период одним файлом (CSV, открывается в Excel). */
export async function GET(req: Request) {
  const session = await currentSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  const url = new URL(req.url);
  const now = new Date();
  const year = new Date(Date.UTC(new Date(now.getTime() + 3 * 3_600_000).getUTCFullYear(), 0, 1) - 3 * 3_600_000);
  const fromQ = url.searchParams.get("from") ?? "";
  const toQ = url.searchParams.get("to") ?? "";
  const from = DATE.test(fromQ) ? new Date(`${fromQ}T00:00:00+03:00`) : year;
  const to = DATE.test(toQ) ? new Date(new Date(`${toQ}T00:00:00+03:00`).getTime() + 86_400_000) : new Date(now.getTime() + 86_400_000);
  const { rows, summary } = await statement(session.userId, from, to);
  const orders = await prisma.order.findMany({ where: { id: { in: rows.map((r) => r.orderId).filter((x): x is string => !!x) } }, select: { id: true, number: true } });
  const num = new Map(orders.map((o) => [o.id, o.number]));
  const lines = [
    ["Дата", "Заказ", "Вид", "Сумма, ₽", "Статус"].map(csv).join(";"),
    ...rows.map((r) => [new Date(r.createdAt.getTime() + 3 * 3_600_000).toISOString().slice(0, 10), r.orderId ? (num.get(r.orderId) ?? "") : "", KIND_LABELS[r.kind], ((["penalty", "commission", "subscription", "driver_counter_price"].includes(r.kind) ? -1 : 1) * r.amount) / 100, r.payoutId ? "в выплате" : "ожидает"].map(csv).join(";")),
    "",
    [csv("Начислено"), csv(summary.accrued / 100)].join(";"),
    [csv("Удержано"), csv(summary.withheld / 100)].join(";"),
    [csv("Итого"), csv(summary.total / 100)].join(";"),
  ];
  return new NextResponse(`\uFEFF${lines.join("\r\n")}`, { headers: { ...noStore, "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="akt-sverki.csv"` } });
}
