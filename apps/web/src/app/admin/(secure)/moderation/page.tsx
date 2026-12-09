import type { Metadata } from "next";
import Link from "next/link";
import { prisma } from "@gvidon/db";
import { BATH_TYPES, LEGAL_FORMS, maskPhone } from "@gvidon/shared";
import { guardPage } from "@/server/staff";

export const metadata: Metadata = { title: "Модерация" };

export default async function ModerationQueue() {
  await guardPage("moderation.view");
  const baths = await prisma.bath.findMany({
    where: { status: "moderation" },
    orderBy: { submittedAt: "asc" },
    take: 100,
    select: {
      id: true,
      title: true,
      type: true,
      submittedAt: true,
      owner: { select: { phone: true, partner: { select: { legalForm: true, status: true } } } },
    },
  });
  return (
    <>
      <h1 className="font-display mb-6 text-3xl text-navy">Модерация бань</h1>
      {baths.length === 0 ? (
        <p className="text-ink/70">Очередь пуста.</p>
      ) : (
        <div className="overflow-x-auto">
        <table className="w-full text-left text-sm" data-testid="moderation-queue">
          <thead className="text-ink/70">
            <tr>
              <th className="py-2 pr-4 font-medium">Баня</th>
              <th className="py-2 pr-4 font-medium">Тип</th>
              <th className="py-2 pr-4 font-medium">Владелец</th>
              <th className="py-2 font-medium">Отправлена (МСК)</th>
            </tr>
          </thead>
          <tbody>
            {baths.map((b) => (
              <tr key={b.id} className="border-t border-navy/10">
                <td className="py-2 pr-4">
                  <Link href={`/admin/moderation/${b.id}`} className="font-medium text-navy underline">
                    {b.title}
                  </Link>
                </td>
                <td className="py-2 pr-4">{BATH_TYPES[b.type as keyof typeof BATH_TYPES]}</td>
                <td className="py-2 pr-4">
                  {maskPhone(b.owner.phone)} · {b.owner.partner ? LEGAL_FORMS[b.owner.partner.legalForm] : "—"}
                  {b.owner.partner?.status === "pending" && <span className="ml-2 rounded bg-amber-100 px-2 text-xs text-amber-900">новый партнёр</span>}
                </td>
                <td className="py-2">{b.submittedAt?.toLocaleString("ru-RU", { timeZone: "Europe/Moscow" })}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      )}
    </>
  );
}
