import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@gvidon/db";
import { innMatchesLegalForm } from "@gvidon/shared";
import { clientIp, hashIp } from "@/server/crypto";
import { noStore, parseJson } from "@/server/http";
import { currentSession } from "@/server/session";
import { audit } from "@/server/staff";

const OFFER_VERSION = "2026-12-06";

const Body = z
  .object({
    name: z.string().trim().min(2).max(120),
    legalForm: z.enum(["individual", "self_employed", "sole_proprietor", "llc"]),
    inn: z.string().regex(/^\d{10}$|^\d{12}$/),
    offer: z.literal(true),
  })
  .strict();

/** Подключение владельца (ТЗ 6.1): правовой статус, ИНН, оферта → роль «владелец», профиль на проверке. */
export async function POST(req: Request) {
  const session = await currentSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const { name, legalForm, inn } = parsed.data;
  if (!innMatchesLegalForm(inn, legalForm)) {
    return NextResponse.json({ error: "invalid_inn", fields: ["inn"] }, { status: 422, headers: noStore });
  }
  const existing = await prisma.partnerProfile.findUnique({ where: { userId: session.userId } });
  if (existing) return NextResponse.json({ error: "already_partner" }, { status: 409, headers: noStore });

  await prisma.$transaction([
    prisma.user.update({ where: { id: session.userId }, data: { name } }),
    prisma.partnerProfile.create({
      data: { userId: session.userId, legalForm, inn, offerVersion: OFFER_VERSION, offerAcceptedAt: new Date() },
    }),
    prisma.userRole.upsert({
      where: { userId_role: { userId: session.userId, role: "owner" } },
      create: { userId: session.userId, role: "owner" },
      update: {},
    }),
    prisma.session.update({ where: { id: session.id }, data: { activeRole: "owner" } }),
  ]);
  await audit(session.userId, "partner.onboard", hashIp(clientIp(req.headers)), { legalForm, offerVersion: OFFER_VERSION });
  return NextResponse.json({ ok: true }, { status: 201, headers: noStore });
}
