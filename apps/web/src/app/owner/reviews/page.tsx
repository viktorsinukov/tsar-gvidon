import type { Metadata } from "next";
import { prisma } from "@gvidon/db";
import { requireOwner } from "@/server/owner";
import { ReplyForm } from "./ReplyForm";

export const metadata: Metadata = { title: "Отзывы" };

export default async function OwnerReviews() {
  const owner = await requireOwner();
  if (!owner) return null;
  const reviews = await prisma.review.findMany({
    where: { bath: { ownerId: owner.session.userId } },
    orderBy: { createdAt: "desc" },
    take: 200,
    select: { id: true, rating: true, text: true, reply: true, status: true, createdAt: true, bath: { select: { title: true } } },
  });
  return (
    <>
      <h1 className="font-display mb-6 text-3xl text-navy">Отзывы</h1>
      {reviews.length === 0 ? (
        <p className="text-ink/70">Отзывов пока нет — они появятся после завершённых заказов.</p>
      ) : (
        <ul className="flex flex-col gap-3" data-testid="owner-reviews">
          {reviews.map((r) => (
            <li key={r.id} className="flex flex-col gap-2 rounded-xl border border-navy/10 bg-white p-4 text-sm">
              <p>
                <span className="font-medium text-navy">{r.bath.title}</span> · <span className="text-gold">{"★".repeat(r.rating)}</span>
                {r.status === "hidden" && <span className="ml-2 rounded bg-gray-200 px-2 text-xs">скрыт модератором</span>}
              </p>
              {r.text && <p>{r.text}</p>}
              {r.reply ? <p className="border-l-2 border-gold pl-3 text-ink/70">Ваш ответ: {r.reply}</p> : <ReplyForm reviewId={r.id} />}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
