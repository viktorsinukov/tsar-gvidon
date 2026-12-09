import { NextResponse } from "next/server";
import { prisma } from "@gvidon/db";
import { bankExchangeFile, partyProblems, periodByIndex, toCp1251, type BankParty, type PayOrder } from "@gvidon/shared";
import { clientIp, hashIp } from "@/server/crypto";
import { env } from "@/server/env";
import { payoutDetailsFull } from "@/server/payoutDetails";
import { audit, requirePermission } from "@/server/staff";

/**
 * Платёжные поручения на выплаты за период — файл «1С: Клиент-банк» (Windows-1251) для интернет-банка платформы.
 * В файл попадают выплаты «к выплате» с проверенными реквизитами; остальные — в списке ?check=1 с причиной.
 * Деньги отправляет банк после подписи бухгалтера; потом выплаты отмечаются «выплачено» в реестре.
 */
export async function GET(req: Request) {
  const staff = await requirePermission(req.headers, "payouts.export");
  if (!staff) return new NextResponse("Not found", { status: 404 });
  const url = new URL(req.url);
  const period = Number(url.searchParams.get("period"));
  if (!Number.isInteger(period) || period < 0) return new NextResponse("Bad request", { status: 400 });
  const e = env();
  const payer: BankParty = { name: e.PAYER_NAME, inn: e.PAYER_INN, kpp: e.PAYER_KPP, account: e.PAYER_ACCOUNT, bik: e.PAYER_BIK, bank: e.PAYER_BANK, corr: e.PAYER_CORR };
  const payerProblems = partyProblems(payer);

  const p = periodByIndex(period);
  const fmt = (d: Date) => new Date(d.getTime() + 3 * 3600_000).toISOString().slice(0, 10).split("-").reverse().join(".");
  const payouts = await prisma.payout.findMany({ where: { periodIndex: period, status: "pending" }, orderBy: { createdAt: "asc" } });
  const orders: PayOrder[] = [];
  const skipped: { payoutId: string; reasons: string[] }[] = [];
  let number = 1;
  for (const po of payouts) {
    const total = Number(po.total);
    if (total <= 0) continue;
    const d = await payoutDetailsFull(po.recipientId);
    const to: BankParty | null = d ? { name: d.holder, inn: d.inn ?? "", account: d.account, bik: d.bik, bank: d.bank } : null;
    const problems = to ? partyProblems(to) : ["реквизиты не заполнены"];
    if (!to || problems.length) {
      skipped.push({ payoutId: po.id, reasons: problems });
      continue;
    }
    orders.push({ number: number++, date: new Date(), kop: total, to, purpose: `Выплата по договору оферты за период ${fmt(p.start)}–${fmt(new Date(p.end.getTime() - 1))}, выплата ${po.id.slice(0, 8)}. Без НДС` });
  }

  if (url.searchParams.get("check") === "1") return NextResponse.json({ payer: payerProblems, ready: orders.length, skipped }, { headers: { "Cache-Control": "no-store" } });
  if (payerProblems.length) return NextResponse.json({ error: "payer_details", problems: payerProblems }, { status: 409, headers: { "Cache-Control": "no-store" } });
  if (orders.length === 0) return NextResponse.json({ error: "nothing_to_pay", skipped }, { status: 409, headers: { "Cache-Control": "no-store" } });

  await audit(staff.session.userId, "payouts.bank_file", hashIp(clientIp(req.headers)), { period, orders: orders.length, skipped: skipped.length }, { type: "payouts" });
  return new NextResponse(Buffer.from(toCp1251(bankExchangeFile(payer, orders))), {
    headers: {
      "Content-Type": "text/plain; charset=windows-1251",
      "Content-Disposition": `attachment; filename="payouts-${period}-1c.txt"`,
      "Cache-Control": "no-store",
    },
  });
}
