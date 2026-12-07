-- Настройки уведомлений: отключённые сочетания «событие:канал».
ALTER TABLE "users" ADD COLUMN "notify_off" TEXT[] DEFAULT ARRAY[]::TEXT[];
