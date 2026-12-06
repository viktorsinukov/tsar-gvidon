/**
 * Выдать или отозвать роль сотрудника. Запускается только на сервере или из CI,
 * у кого есть доступ к базе, — через сайт права сотрудника не выдаются.
 *
 *   pnpm --filter @gvidon/db grant-staff +79123456714 admin
 *   pnpm --filter @gvidon/db grant-staff +79123456714 admin --revoke
 *
 * Пользователь должен хотя бы раз войти на сайт по SMS. Каждое действие пишется в журнал.
 */
import { PrismaClient, StaffRole } from "@prisma/client";

const ROLES = Object.values(StaffRole);

async function main() {
  const [phoneArg, roleArg, flag] = process.argv.slice(2);
  const digits = (phoneArg ?? "").replace(/\D/g, "").replace(/^[78]/, "");
  const phone = digits.length === 10 ? `+7${digits}` : null;
  if (!phone || !roleArg || !ROLES.includes(roleArg as StaffRole)) {
    console.error(`Использование: grant-staff <телефон> <${ROLES.join("|")}> [--revoke]`);
    process.exit(2);
  }
  const role = roleArg as StaffRole;
  const prisma = new PrismaClient();
  try {
    const user = await prisma.user.findUnique({ where: { phone } });
    if (!user) {
      console.error("Пользователь не найден: сначала войдите на сайт по этому номеру.");
      process.exit(1);
    }
    if (flag === "--revoke") {
      await prisma.staffMember.deleteMany({ where: { userId: user.id, role } });
      // Отзыв прав завершает все сессии сотрудника.
      await prisma.session.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } });
    } else {
      await prisma.staffMember.upsert({
        where: { userId_role: { userId: user.id, role } },
        create: { userId: user.id, role },
        update: {},
      });
    }
    await prisma.auditLog.create({
      data: {
        action: flag === "--revoke" ? "staff.revoke" : "staff.grant",
        entityType: "user",
        entityId: user.id,
        data: { role, via: "cli" },
      },
    });
    console.log(flag === "--revoke" ? `Роль ${role} отозвана` : `Роль ${role} выдана`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
