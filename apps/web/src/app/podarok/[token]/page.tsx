import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@gvidon/db";
import { rub } from "@/lib/format";

export const metadata: Metadata = { title: "Баня в подарок", robots: { index: false } };
export const dynamic = "force-dynamic";

/** Открытка для печати (ссылка из письма): код, сумма, пожелание. Без персональных данных — только имена. */
export default async function PostcardPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{20,40}$/.test(token)) notFound();
  const c = await prisma.giftCertificate.findUnique({ where: { cardToken: token }, select: { code: true, amount: true, fromName: true, recipientName: true, message: true, expiresAt: true, status: true } });
  if (!c || c.status === "refunded" || c.status === "scheduled" || c.status === "awaiting_payment") notFound();
  return (
    <main style={{ minHeight: "100dvh", display: "flex", alignItems: "center", justifyContent: "center", padding: "24px", background: "#f3e9d8", fontFamily: "var(--font-manrope), sans-serif" }}>
      <div style={{ width: "min(640px, 100%)", aspectRatio: "16 / 10", borderRadius: "24px", background: "linear-gradient(135deg,#2b4468,#15263b)", border: "4px solid #c9962f", padding: "32px", display: "flex", flexDirection: "column", gap: "12px", color: "#f3e9d8", boxSizing: "border-box" }} data-testid="postcard">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
          <span style={{ fontFamily: "var(--font-monomakh), serif", fontSize: "32px" }}>Царь Гвидон</span>
          <span style={{ fontSize: "14px", color: "#d9a532" }}>до {c.expiresAt.toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Moscow" })}</span>
        </div>
        <span style={{ fontFamily: "var(--font-monomakh), serif", fontSize: "48px", color: "#d9a532", marginTop: "auto" }}>Баня в подарок</span>
        <span style={{ fontSize: "18px" }}>
          {c.recipientName}, от {c.fromName}
          {c.message ? `: «${c.message}»` : ""}
        </span>
        <span style={{ font: "800 18px var(--font-manrope)", letterSpacing: ".12em" }}>
          {c.code} · {rub(c.amount)}
        </span>
        <span style={{ fontSize: "14px", color: "#c9b9a3" }}>Войдите на сайте по номеру, на который оформлен подарок, — сертификат уже в разделе «Сертификаты».</span>
      </div>
    </main>
  );
}
