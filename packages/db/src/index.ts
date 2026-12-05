import { PrismaClient } from "@prisma/client";

export * from "@prisma/client";

// Один клиент на процесс; в разработке переживает горячую перезагрузку Next.js.
const globalForPrisma = globalThis as unknown as { __gvidonPrisma?: PrismaClient };

export const prisma: PrismaClient =
  globalForPrisma.__gvidonPrisma ??
  new PrismaClient({
    // В логах не должно быть параметров запросов: там могут быть персональные данные.
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.__gvidonPrisma = prisma;
