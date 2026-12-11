import { defineConfig } from "prisma/config";

// Prisma 7: настройки командной строки (генерация, миграции, diff в CI).
// Переменные окружения Prisma сама больше не читает: DATABASE_URL задаёт окружение (CI, контейнер миграций, .env у разработчика).
// Без DATABASE_URL работает только `prisma generate` — например, при установке зависимостей в Docker.
const url = process.env.DATABASE_URL;

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  ...(url ? { datasource: { url } } : {}),
});
