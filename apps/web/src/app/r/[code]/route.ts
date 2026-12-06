import { NextResponse } from "next/server";
import { prisma } from "@gvidon/db";
import { DEFAULT_SETTINGS } from "@gvidon/shared";
import { isReferralCode } from "@gvidon/shared/server";
import { clientIp, hashIp } from "@/server/crypto";
import { REF_COOKIE, refCookieValue } from "@/server/referral";

/**
 * Реферальная ссылка gvidon.ru/r/CODE: запоминаем пригласившего (первая ссылка, 30 дней)
 * и ведём на главную. Неизвестный код — просто на главную.
 */
export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const origin = process.env.APP_ORIGIN ?? new URL(req.url).origin;
  const res = NextResponse.redirect(new URL("/?ref=1", origin), 302);
  if (!isReferralCode(code)) return res;
  const inviter = await prisma.user.findUnique({ where: { referralCode: code }, select: { id: true } });
  if (!inviter) return res;

  const ipHash = hashIp(clientIp(req.headers));
  const dayAgo = new Date(Date.now() - 86_400_000);
  if ((await prisma.referralVisit.count({ where: { inviterId: inviter.id, ipHash, createdAt: { gt: dayAgo } } })) === 0) {
    await prisma.referralVisit.create({ data: { inviterId: inviter.id, ipHash } });
  }
  // Атрибуция по первой ссылке: уже поставленную метку не перезаписываем.
  const existing = req.headers.get("cookie")?.includes(`${REF_COOKIE}=`);
  if (!existing) {
    res.cookies.set(REF_COOKIE, refCookieValue(code, new Date()), {
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
      maxAge: DEFAULT_SETTINGS.referral.attributionDays * 86_400,
    });
  }
  return res;
}
