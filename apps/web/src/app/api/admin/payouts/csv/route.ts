import { NextResponse } from "next/server";
import { prisma } from "@gvidon/db";
import { LEGAL_FORMS } from "@gvidon/shared";
import { clientIp, hashIp } from "@/server/crypto";
import { toCsv } from "@/server/ledger";
import { audit, requirePermission } from "@/server/staff";

/** Выгрузка реестра выплат за период для бухгалтерии (CSV, разделитель «;», UTF-8 с BOM для Excel). */
export async function GET(req: Request) {
  const staff = await requirePermission(req.headers, "payouts.export");
  if (!staff) return new NextResponse("Not found", { status: 404 });
  const period = Number(new URL(req.url).searchParams.get("period"));
  if (!Number.isInteger(period) || period < 0) return new NextResponse("Bad request", { status: 400 });
  const payouts = await prisma.payout.findMany({ where: { periodIndex: period }, orderBy: { createdAt: "asc" } });
  const users = await prisma.user.findMany({ where: { id: { in: payouts.map((p) => p.recipientId) } }, select: { id: true, name: true, partner: { select: { inn: true, legalForm: true } } } });
  const byId = new Map(users.map((u) => [u.id, u]));
  const rows: (string | number)[][] = [["Получатель", "Правовой статус", "ИНН", "Начислено, ₽", "Удержано, ₽", "К выплате, ₽", "Статус", "ID выплаты"]];
  for (const p of payouts) {
    const u = byId.get(p.recipientId);
    rows.push([
      u?.name ?? "",
      u?.partner ? LEGAL_FORMS[u.partner.legalForm] : "",
      u?.partner?.inn ?? "",
      (Number(p.accrued) / 100).toFixed(2),
      (Number(p.withheld) / 100).toFixed(2),
      (Number(p.total) / 100).toFixed(2),
      p.status === "paid" ? "выплачено" : "к выплате",
      p.id,
    ]);
  }
  await audit(staff.session.userId, "payouts.export", hashIp(clientIp(req.headers)), { period, rows: payouts.length, fields: rows[0] }, { type: "payouts" });
  return new NextResponse(toCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="payouts-${period}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
