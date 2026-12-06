import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { bathView, ownedBath, requireOwner } from "@/server/owner";
import { BathWizard } from "./BathWizard";

export const metadata: Metadata = { title: "Карточка бани" };

export default async function BathEditPage({ params }: { params: Promise<{ id: string }> }) {
  const owner = await requireOwner();
  if (!owner) notFound();
  const bath = await ownedBath(owner.session.userId, (await params).id);
  if (!bath) notFound();
  return <BathWizard initial={await bathView(bath)} />;
}
