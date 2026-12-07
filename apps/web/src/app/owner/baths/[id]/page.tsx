import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@gvidon/db";
import { brandItem } from "@gvidon/shared";
import { bathView, ownedBath, requireOwner } from "@/server/owner";
import { BathWizard } from "./BathWizard";

export const metadata: Metadata = { title: "Карточка бани" };

/** Мастер бани по прототипам 6.1–6.4: основное и фото, что внутри, комплект и допы, правила и видео. */
export default async function BathEditPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ step?: string }> }) {
  const owner = await requireOwner();
  if (!owner) notFound();
  const uid = owner.session.userId;
  const bath = await ownedBath(uid, (await params).id);
  if (!bath) notFound();
  const [view, extras, brand, partner, showExtras, tubs] = await Promise.all([
    bathView(bath),
    prisma.ownerExtra.findMany({ where: { ownerId: uid }, select: { id: true, category: true, title: true, note: true, price: true, active: true } }),
    prisma.ownerBrandStock.findMany({ where: { ownerId: uid }, select: { itemCode: true, qty: true, status: true } }),
    prisma.partnerProfile.findUnique({ where: { userId: uid }, select: { tariff: true } }),
    prisma.ownerService.findFirst({ where: { ownerId: uid, code: "show_extras", active: true }, select: { id: true } }),
    prisma.bath.findMany({ where: { ownerId: uid, id: { not: bath.id }, type: { in: ["hot_tub", "plunge_pool"] } }, select: { title: true } }),
  ]);
  const step = Number((await searchParams).step);
  return (
    <BathWizard
      initial={view}
      initialStep={step >= 1 && step <= 4 ? step : 1}
      extras={extras.map((e) => ({ ...e, price: Math.round(e.price / 100) }))}
      brand={{ tariff: partner?.tariff === "brand", owned: brand.filter((b) => b.status === "placed").map((b) => `${(brandItem(b.itemCode)?.title ?? b.itemCode).toLowerCase()} ×${b.qty}`) }}
      showExtras={Boolean(showExtras)}
      tubs={tubs.map((t) => t.title)}
    />
  );
}
