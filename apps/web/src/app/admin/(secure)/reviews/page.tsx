import type { Metadata } from "next";
import { prisma } from "@gvidon/db";
import { ReviewToggle } from "./ReviewToggle";
import { guardPage } from "@/server/staff";

export const metadata: Metadata = { title: "Отзывы" };

export default async function AdminReviews() {
  await guardPage("reviews.view");
  const reviews = await prisma.review.findMany({
    orderBy: { createdAt: "desc" },
    take: 200,
    select: { id: true, rating: true, text: true, reply: true, status: true, bath: { select: { title: true } } },
  });
  return (
    <>
      <h1 className="font-display mb-6 text-3xl text-navy">Отзывы</h1>
      <ul className="flex flex-col gap-3" data-testid="admin-reviews">
        {reviews.map((r) => (
          <li key={r.id} className={`flex flex-wrap items-start gap-3 rounded-xl border border-navy/10 p-3 text-sm ${r.status === "hidden" ? "opacity-60" : ""}`}>
            <div className="min-w-0 flex-1">
              <p>
                <span className="font-medium">{r.bath.title}</span> · <span className="text-gold">{"★".repeat(r.rating)}</span>
              </p>
              {r.text && <p>{r.text}</p>}
              {r.reply && <p className="text-ink/70">Ответ: {r.reply}</p>}
            </div>
            <ReviewToggle id={r.id} hidden={r.status === "hidden"} />
          </li>
        ))}
      </ul>
    </>
  );
}
