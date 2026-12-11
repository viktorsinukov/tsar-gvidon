import { NextResponse } from "next/server";
import { prisma } from "@gvidon/db";
import { DEFAULT_SETTINGS, adLanding } from "@gvidon/shared";
import { AD_CODE, AD_COOKIE, adCookieValue } from "@/server/ads";

/**
 * Рекламная ссылка gvidon.ru/a/CODE (для Яндекс Директа, блогеров, листовок): запоминаем кампанию на 30 дней
 * и ведём на страницу из ?to= (только свою; по умолчанию главная) с метками UTM и yclid — их видит Метрика.
 * Зарегистрировавшись, клиент получит 1 000 ₽, если его никто не пригласил. Неизвестная или выключенная ссылка — без бонуса.
 */
export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const origin = process.env.APP_ORIGIN ?? new URL(req.url).origin;
  const res = NextResponse.redirect(new URL(adLanding(new URL(req.url).searchParams), origin), 302);
  if (!AD_CODE.test(code)) return res;
  const campaign = await prisma.adCampaign.findUnique({ where: { code }, select: { active: true } });
  if (!campaign?.active) return res;
  res.cookies.set(AD_COOKIE, adCookieValue(code, new Date()), {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: DEFAULT_SETTINGS.ads.attributionDays * 86_400,
  });
  return res;
}
