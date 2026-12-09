/**
 * Подготовка нагрузочного теста с оформлением заказов (только демо-режим):
 * N тестовых клиентов с готовыми сессиями и список опубликованных бань с точкой в зоне доставки.
 *   DEMO_MODE=1 pnpm --filter @gvidon/web load:prep /tmp/perf/load.json 500
 * Клиенты — номера +7999000XXXX; повторный запуск их не дублирует, а выдаёт новые сессии.
 */
import { createHash, randomBytes } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { prisma } from "@gvidon/db";
import { generateReferralCode } from "@gvidon/shared/server";

if (process.env.DEMO_MODE !== "1") {
  console.error("Только для демо-режима: DEMO_MODE=1");
  process.exit(2);
}
// Проверка после нагрузки: ни одна баня не забронирована дважды на пересекающиеся даты
if (process.argv[2] === "verify") {
  const [row] = await prisma.$queryRaw<{ n: bigint }[]>`
    SELECT count(*) AS n FROM calendar_blocks a JOIN calendar_blocks b
      ON a.bath_id = b.bath_id AND a.id < b.id AND a.kind = 'service_order' AND b.kind = 'service_order'
     AND a.starts_at < b.ends_at AND b.starts_at < a.ends_at
     WHERE EXISTS (SELECT 1 FROM orders o JOIN users u ON u.id = o.client_id
                    WHERE o.id IN (a.order_id, b.order_id) AND u.phone LIKE '+7999000%')`;
  const [orders] = await prisma.$queryRaw<{ n: bigint }[]>`SELECT count(*) AS n FROM orders o JOIN users u ON u.id = o.client_id WHERE u.phone LIKE '+7999000%'`;
  console.log(`Заказов от нагрузочных клиентов: ${orders?.n ?? 0}; двойных бронирований: ${row?.n ?? 0}`);
  await prisma.$disconnect();
  process.exit(Number(row?.n ?? 0) > 0 ? 1 : 0);
}
const out = process.argv[2] ?? "/tmp/load.json";
const n = Math.min(Number(process.argv[3] ?? 500), 2000);

const tokens: string[] = [];
for (let i = 0; i < n; i++) {
  const phone = `+7999000${String(i).padStart(4, "0")}`;
  const user =
    (await prisma.user.findUnique({ where: { phone } })) ??
    (await prisma.user.create({
      data: {
        phone,
        name: `Нагрузка ${i}`,
        referralCode: generateReferralCode(),
        roles: { create: [{ role: "client" }] },
        consents: { create: (["terms", "privacy", "personal_data"] as const).map((kind) => ({ kind, version: "2026-12-05" })) },
      },
    }));
  const token = randomBytes(32).toString("base64url");
  await prisma.session.create({ data: { userId: user.id, tokenHash: createHash("sha256").update(token).digest("hex"), expiresAt: new Date(Date.now() + 86_400_000), ipHash: "load" } });
  tokens.push(token);
}

const baths = await prisma.$queryRaw<{ id: string; lat: number; lng: number }[]>`
  SELECT id::text, ST_Y(base_point::geometry) AS lat, ST_X(base_point::geometry) AS lng
  FROM baths WHERE status = 'published' AND base_point IS NOT NULL`;

await writeFile(out, JSON.stringify({ tokens, baths }));
console.log(`load-prep: ${tokens.length} клиентов, ${baths.length} бань → ${out}`);
await prisma.$disconnect();
