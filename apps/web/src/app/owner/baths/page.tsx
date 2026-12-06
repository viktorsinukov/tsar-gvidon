import type { Metadata } from "next";
import Link from "next/link";
import { prisma } from "@gvidon/db";
import { BATH_TYPES } from "@gvidon/shared";
import { requireOwner } from "@/server/owner";
import { StatusBadge } from "@/components/ui";
import { NewBath } from "./NewBath";

export const metadata: Metadata = { title: "Мои бани" };

export default async function BathsPage() {
  const owner = await requireOwner();
  if (!owner) return null;
  const baths = await prisma.bath.findMany({
    where: { ownerId: owner.session.userId },
    orderBy: { createdAt: "desc" },
    select: { id: true, title: true, type: true, status: true, moderationNote: true, priceDay1: true },
  });
  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-3xl text-navy">Мои бани</h1>
        <NewBath />
      </div>
      {baths.length === 0 ? (
        <p className="text-ink/70">Пока нет ни одной бани.</p>
      ) : (
        <ul className="flex flex-col gap-3" data-testid="baths-list">
          {baths.map((b) => (
            <li key={b.id} className="rounded-xl border border-navy/10 bg-white p-4">
              <div className="flex flex-wrap items-center gap-3">
                <Link href={`/owner/baths/${b.id}`} className="text-lg font-semibold text-navy hover:underline">
                  {b.title}
                </Link>
                <StatusBadge status={b.status} />
                <span className="text-sm text-ink/60">{BATH_TYPES[b.type as keyof typeof BATH_TYPES]}</span>
                {b.priceDay1 !== null && <span className="ml-auto text-sm">от {(b.priceDay1 / 100).toLocaleString("ru-RU")} ₽/сут</span>}
              </div>
              {b.status === "rejected" && b.moderationNote && (
                <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">Причина: {b.moderationNote}</p>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
