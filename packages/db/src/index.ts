import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/prisma/client";

export * from "./generated/prisma/client";

// Один клиент на процесс; в разработке переживает горячую перезагрузку Next.js.
const globalForPrisma = globalThis as unknown as { __gvidonPrisma?: PrismaClient };

function createClient(): PrismaClient {
  // Prisma 7 ходит в базу через драйвер pg. Пул и тайм-ауты — как были в Prisma 6:
  // 5 секунд на подключение (у pg по умолчанию ждать вечно), не больше 10 соединений на процесс.
  const adapter = new PrismaPg({
    connectionString: process.env.DATABASE_URL,
    max: Number(process.env.DATABASE_POOL_MAX ?? 10),
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 10_000,
  });
  return new PrismaClient({
    adapter,
    // В логах не должно быть параметров запросов: там могут быть персональные данные.
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });
}

export const prisma: PrismaClient = globalForPrisma.__gvidonPrisma ?? createClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.__gvidonPrisma = prisma;
