import QRCode from "qrcode";
import { prisma } from "@gvidon/db";
import { maskPhone, shareLinks } from "@gvidon/shared";
import { referralStats } from "@/server/referral";
import { dt, rub } from "@/lib/format";
import { CopyButton } from "./CopyButton";

/** Экран «Пригласи друга» (ТЗ 9): ссылка, QR, «Поделиться», воронка, приглашённые, заработано и ожидает. */
export async function ReferralScreen({ userId, partner }: { userId: string; partner: boolean }) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { referralCode: true } });
  const url = `${process.env.APP_ORIGIN ?? "http://localhost:3000"}/r/${user.referralCode}`;
  const svg = await QRCode.toString(url, { type: "svg", margin: 1, color: { dark: "#15263b", light: "#ffffff" } });
  const qr = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
  const share = shareLinks(url);
  const s = await referralStats(userId);

  return (
    <div className="flex flex-col gap-6">
      <section className="grid gap-6 rounded-2xl bg-white p-5 md:grid-cols-[1fr_auto]">
        <div className="flex flex-col gap-3">
          <p>
            Другу — <b>1 000 ₽</b> на первый заказ сразу после регистрации. Вам — <b>1 000 ₽</b>, когда он завершит первый заказ
            {partner ? " (к выплате)." : " (на бонусный баланс)."}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <code className="rounded-lg bg-paper px-3 py-2 font-mono text-sm" data-testid="referral-link">
              {url}
            </code>
            <CopyButton text={url} />
          </div>
          <div className="flex flex-wrap gap-2 text-sm">
            <a href={share.telegram} target="_blank" rel="noopener noreferrer" className="btn inline-flex items-center rounded-full border border-navy/20 px-4">
              Telegram
            </a>
            <a href={share.whatsapp} target="_blank" rel="noopener noreferrer" className="btn inline-flex items-center rounded-full border border-navy/20 px-4">
              WhatsApp
            </a>
            <a href={share.vk} target="_blank" rel="noopener noreferrer" className="btn inline-flex items-center rounded-full border border-navy/20 px-4">
              ВКонтакте
            </a>
            <a href={share.sms} className="btn inline-flex items-center rounded-full border border-navy/20 px-4">
              SMS
            </a>
          </div>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element -- QR сгенерирован на сервере как data: SVG */}
        <img src={qr} alt="QR-код реферальной ссылки" className="size-40" data-testid="referral-qr" />
      </section>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-5" data-testid="referral-funnel">
        {[
          ["Перешли", String(s.visits)],
          ["Зарегистрировались", String(s.registered)],
          ["Сделали заказ", String(s.ordered)],
          ["Заработано", rub(s.earned)],
          ["Ожидает", rub(s.pending)],
        ].map(([k, v]) => (
          <div key={k} className="rounded-xl bg-paper p-3">
            <p className="text-xs text-ink/60">{k}</p>
            <p className="text-xl font-semibold text-navy">{v}</p>
          </div>
        ))}
      </section>

      {s.invited.length > 0 && (
        <div className="overflow-x-auto">
        <table className="w-full text-left text-sm" data-testid="referral-table">
          <thead className="text-ink/60">
            <tr>
              <th className="py-2 pr-4 font-medium">Телефон</th>
              <th className="py-2 pr-4 font-medium">Регистрация</th>
              <th className="py-2 font-medium">Первый заказ</th>
            </tr>
          </thead>
          <tbody>
            {s.invited.map((u, i) => (
              <tr key={i} className="border-t border-navy/10">
                <td className="py-2 pr-4 font-mono">{maskPhone(u.phone)}</td>
                <td className="py-2 pr-4">{dt(u.at)}</td>
                <td className="py-2">{u.ordered ? "завершён — засчитан" : "ещё нет"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      )}

      <section className="text-sm text-ink/70">
        <h2 className="mb-1 font-semibold text-navy">Правила</h2>
        <p>Засчитываются только новые пользователи, пришедшие по вашей ссылке в течение 30 дней. Себя пригласить нельзя; отменённые заказы не считаются. Подозрительные случаи проверяет модератор.</p>
      </section>
    </div>
  );
}
