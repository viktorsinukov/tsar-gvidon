#!/usr/bin/env bash
# Запуск демо при каждом старте Codespace: база, хранилище, сайт (порт 3000) и CRM (порт 3300).
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f .env.demo ] || { echo "Сначала выполните bash .devcontainer/setup.sh"; exit 1; }

# CRM появилась позже сайта: дописываем её настройки в уже созданный .env.demo (один раз)
if ! grep -q '^CRM_DATA_KEYS=' .env.demo; then
  APP=$(grep '^APP_ORIGIN=' .env.demo | cut -d= -f2-)
  CRM_URL="http://localhost:3300"
  if [ -n "${CODESPACE_NAME:-}" ]; then CRM_URL="https://${CODESPACE_NAME}-3300.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:-app.github.dev}"; fi
  umask 077
  cat >> .env.demo <<ENV
CRM_ORIGIN=$CRM_URL
ADMIN_ORIGIN=$APP
CRM_DATA_KEYS=1:$(openssl rand -base64 32 | tr -d '\n')
CRM_INDEX_KEY=$(openssl rand -hex 32)
CRM_ALLOW_ANY_IP=1
TELEPHONY_PROVIDER=test
TELEPHONY_FILE_PATH=/tmp/gvidon-demo-telephony.log
ENV
fi

docker compose up -d db s3
set -a; . ./.env.demo; set +a
# Новые миграции из свежего кода — до запуска (повторный запуск безопасен)
for _ in $(seq 1 30); do docker compose exec -T db pg_isready -U gvidon >/dev/null 2>&1 && break; sleep 1; done
pnpm db:deploy >/tmp/gvidon-migrate.log 2>&1 || { echo "Миграции не прошли — см. /tmp/gvidon-migrate.log"; exit 1; }
# Демо-данные (повторный запуск дописывает только новое, например CRM)
pnpm --filter @gvidon/web demo:seed >/tmp/gvidon-seed.log 2>&1 || echo "Демо-данные не обновились — см. /tmp/gvidon-seed.log"

# Сборка — если её нет или код изменился с прошлой сборки
REV=$(git rev-parse HEAD 2>/dev/null || echo none)
for app in web crm; do
  if [ ! -f "apps/$app/.next/BUILD_ID" ] || [ "$(cat "apps/$app/.next/.gvidon-rev" 2>/dev/null)" != "$REV" ]; then
    pnpm --filter "@gvidon/$app" build && echo "$REV" > "apps/$app/.next/.gvidon-rev"
  fi
done

pkill -f "next start" 2>/dev/null || true
(cd apps/web && nohup pnpm exec next start -p 3000 > /tmp/gvidon-site.log 2>&1 &)
(cd apps/crm && nohup pnpm exec next start -p 3300 > /tmp/gvidon-crm.log 2>&1 &)
echo "Сайт: порт 3000 (лог /tmp/gvidon-site.log), тестовые аккаунты — на странице /demo."
echo "CRM: порт 3300 (лог /tmp/gvidon-crm.log) — вход из админки, пункт «CRM →»."
