import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@gvidon/db";
import { rub } from "@/lib/format";
import { env } from "@/server/env";
import { returnPathFor } from "@/server/pay/flow";
import { currentSession } from "@/server/session";
import { SandboxButtons } from "./SandboxButtons";

export const metadata: Metadata = { title: "Песочница оплаты", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/**
 * Страница оплаты песочницы (PAYMENT_PROVIDER=sandbox) — вместо страницы банка ЮKassa.
 * Показывает, что именно будет заморожено, и даёт два исхода: «Оплатить» или «Отказаться».
 */
export default async function SandboxPayPage({ params }: { params: Promise<{ id: string }> }) {
  if (env().PAYMENT_PROVIDER !== "sandbox" && env().E2E !== "1") notFound();
  const s = await currentSession();
  const { id } = await params;
  if (!s) redirect(`/login?next=/pay/sandbox/${encodeURIComponent(id)}`);
  const row = await prisma.payment.findUnique({ where: { providerPaymentId: id } });
  if (!row || row.clientId !== s.userId) notFound();
  const orders = await prisma.order.findMany({ where: { paymentId: row.id }, orderBy: { number: "asc" }, select: { id: true, number: true, groupId: true, orderTotal: true, deposit: true, bath: { select: { title: true } } } });
  if (row.status !== "pending") redirect(await returnPathFor(row.id));
  const what = row.purpose === "certificate" ? "подарочный сертификат" : row.purpose === "bather" ? "банщик к заказу" : null;
  return (
    <main style={{ fontFamily: "var(--font-manrope), sans-serif", color: "#15263b", background: "#f6f3ee", minHeight: "100vh" }}>
      <div style={{ maxWidth: "520px", margin: "0 auto", padding: "40px 20px", display: "flex", flexDirection: "column", gap: "16px" }}>
        <p style={{ margin: 0, padding: "10px 14px", borderRadius: "12px", background: "#fbf3e0", border: "1.5px solid #c9962f", fontSize: "14px", lineHeight: "20px" }} data-testid="sandbox-banner">
          <strong>Песочница оплаты.</strong> Здесь будет страница банка ЮKassa. Деньги не списываются — выберите, как прошла оплата.
        </p>
        <section style={{ display: "flex", flexDirection: "column", gap: "10px", padding: "24px", borderRadius: "20px", background: "#ffffff", boxShadow: "0 8px 24px rgba(12,22,36,.08)" }}>
          <h1 style={{ margin: 0, fontSize: "24px", fontWeight: 800 }}>{what ? `Оплата: ${what}` : "Оплата заказа"}</h1>
          {orders.map((o) => (
            <div key={o.id} style={{ display: "flex", justifyContent: "space-between", gap: "12px", fontSize: "14px" }}>
              <span>
                №{o.number} · {o.bath.title}
              </span>
              <span style={{ whiteSpace: "nowrap" }}>
                {rub(o.orderTotal)} + залог {rub(o.deposit)}
              </span>
            </div>
          ))}
          {row.bonusUsed + row.certUsed > 0 && <div style={{ fontSize: "14px", color: "#5a4a3c" }}>Бонусами и сертификатом: −{rub(row.bonusUsed + row.certUsed)}</div>}
          <div style={{ display: "flex", justifyContent: "space-between", paddingTop: "10px", borderTop: "1px solid #e6e0d6", fontSize: "18px", fontWeight: 800 }}>
            <span>{what ? "К оплате" : "Будет заморожено"}</span>
            <span data-testid="sandbox-amount">{rub(row.amount + row.deposit)}</span>
          </div>
          <p style={{ margin: 0, fontSize: "12px", lineHeight: "16px", color: "#5a4a3c" }}>
            {what ? "Деньги спишутся сразу после оплаты." : "Списание — после подтверждения владельцем. Отказ или 10 минут без ответа — заморозка снимается. Залог возвращается после сдачи бани."}
          </p>
          <SandboxButtons id={id} />
        </section>
      </div>
    </main>
  );
}
