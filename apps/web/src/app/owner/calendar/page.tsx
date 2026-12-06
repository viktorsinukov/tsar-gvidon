import type { Metadata } from "next";
import { prisma } from "@gvidon/db";
import { requireOwner } from "@/server/owner";
import { CalendarClient } from "./CalendarClient";

export const metadata: Metadata = { title: "Календарь" };

export default async function CalendarPage() {
  const owner = await requireOwner();
  if (!owner) return null;
  const baths = await prisma.bath.findMany({
    where: { ownerId: owner.session.userId, status: { not: "hidden" } },
    orderBy: { createdAt: "asc" },
    select: { id: true, title: true },
  });
  return (
    <>
      <h1 className="font-display mb-6 text-3xl text-navy">Календарь</h1>
      {baths.length === 0 ? <p className="text-ink/70">Сначала добавьте баню.</p> : <CalendarClient baths={baths} />}
    </>
  );
}
