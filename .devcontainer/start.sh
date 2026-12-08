#!/usr/bin/env bash
# Запуск демо при каждом старте Codespace: база, хранилище, сайт на порту 3000.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f .env.demo ] || { echo "Сначала выполните bash .devcontainer/setup.sh"; exit 1; }
docker compose up -d db s3
set -a; . ./.env.demo; set +a
# Новые миграции из свежего кода — до запуска сайта (повторный запуск безопасен)
for _ in $(seq 1 30); do docker compose exec -T db pg_isready -U gvidon >/dev/null 2>&1 && break; sleep 1; done
pnpm db:deploy >/tmp/gvidon-migrate.log 2>&1 || { echo "Миграции не прошли — см. /tmp/gvidon-migrate.log"; exit 1; }
if [ ! -d apps/web/.next ]; then pnpm --filter @gvidon/web build; fi
pkill -f "next start" 2>/dev/null || true
cd apps/web
nohup pnpm exec next start -p 3000 > /tmp/gvidon-site.log 2>&1 &
echo "Сайт запускается: порт 3000 (лог: /tmp/gvidon-site.log). Тестовые аккаунты — на странице /demo."
