import { NextResponse } from "next/server";
import { prisma } from "@gvidon/db";
import { clientIp, hashIp, randomToken, sha256 } from "@/server/crypto";
import { env } from "@/server/env";
import { audit, requirePermission } from "@/server/staff";

/** Пропуск в CRM живёт минуту и срабатывает один раз. */
const SSO_TTL_MS = 60_000;

/**
 * Переход из админки в CRM: сотрудник с правом «CRM — смотреть» получает одноразовый пропуск,
 * CRM меняет его на свою сессию, привязанную к этой сессии админки (вход и 2FA — здесь, один раз).
 */
export async function GET(req: Request) {
  const staff = await requirePermission(req.headers, "crm.view");
  const origin = env().CRM_ORIGIN;
  if (!staff || !origin) return new NextResponse("Not found", { status: 404 });
  const token = randomToken();
  await prisma.crmSsoToken.create({ data: { tokenHash: sha256(token), userId: staff.session.userId, adminSessionId: staff.session.id, expiresAt: new Date(Date.now() + SSO_TTL_MS) } });
  await audit(staff.session.userId, "crm.sso_issued", hashIp(clientIp(req.headers)), {}, { type: "user" });
  return NextResponse.redirect(`${origin}/sso?t=${encodeURIComponent(token)}`, { status: 303, headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
}
