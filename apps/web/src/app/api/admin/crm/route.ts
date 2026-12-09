import { NextResponse } from "next/server";
import { prisma } from "@gvidon/db";
import { clientIp, hashIp, randomToken, sha256 } from "@/server/crypto";
import { env } from "@/server/env";
import { audit, requireStaff } from "@/server/staff";

/** Пропуск в CRM живёт минуту и срабатывает один раз. */
const SSO_TTL_MS = 60_000;

/**
 * Переход из админки в CRM: сотрудник с правом «CRM» или «Входящие» получает одноразовый пропуск,
 * CRM меняет его на свою сессию, привязанную к этой сессии админки (вход и 2FA — здесь, один раз).
 */
export async function GET(req: Request) {
  // CRM нужна продажам (сделки) и поддержке (входящие)
  const staff = await requireStaff(req.headers);
  const origin = env().CRM_ORIGIN;
  if (!staff || !origin || !(staff.perms.has("crm.view") || staff.perms.has("inbox.view"))) return new NextResponse("Not found", { status: 404 });
  const token = randomToken();
  await prisma.crmSsoToken.create({ data: { tokenHash: sha256(token), userId: staff.session.userId, adminSessionId: staff.session.id, expiresAt: new Date(Date.now() + SSO_TTL_MS) } });
  await audit(staff.session.userId, "crm.sso_issued", hashIp(clientIp(req.headers)), {}, { type: "user" });
  return NextResponse.redirect(`${origin}/sso?t=${encodeURIComponent(token)}`, { status: 303, headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
}
