// Таймер раз в минуту: дёргает /api/cron/sweep сайта (истёкшие заявки, неоплаченные брони, автоприёмка актов,
// абонентская плата, напоминания, синхронизация календарей). Секрет CRON_SECRET — из Lockbox.
module.exports.handler = async function () {
  const url = `${process.env.APP_URL}/api/cron/sweep`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` }, signal: AbortSignal.timeout(25000) });
  const body = await res.text();
  if (!res.ok) throw new Error(`cron sweep ${res.status}`);
  return { statusCode: 200, body };
};
