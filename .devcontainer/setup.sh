#!/usr/bin/env bash
# Первичная настройка демо: зависимости, секреты, база, хранилище, сборка, демо-данные.
# Секреты генерируются случайно внутри этого Codespace и никуда не уходят.
set -euo pipefail
cd "$(dirname "$0")/.."

# В образе pnpm уже стоит, а corepack не может перезаписать его ссылку — ставим нужную версию через npm.
PNPM_VERSION=$(node -p "require('./package.json').packageManager.split('@')[1]")
if [ "$(pnpm --version 2>/dev/null)" != "$PNPM_VERSION" ]; then npm install -g "pnpm@$PNPM_VERSION"; fi
docker compose up -d db s3

ENV_FILE=.env.demo
if [ ! -f "$ENV_FILE" ]; then
  ORIGIN="http://localhost:3000"
  if [ -n "${CODESPACE_NAME:-}" ]; then
    ORIGIN="https://${CODESPACE_NAME}-3000.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:-app.github.dev}"
  fi
  umask 077
  cat > "$ENV_FILE" <<ENV
NODE_ENV=production
DEMO_MODE=1
APP_ORIGIN=$ORIGIN
DATABASE_URL=postgresql://gvidon:gvidon@localhost:5432/gvidon
REDIS_URL=redis://localhost:6379
OTP_PEPPER=$(openssl rand -base64 48 | tr -d '\n')
SESSION_SECRET=$(openssl rand -base64 48 | tr -d '\n')
CRON_SECRET=$(openssl rand -hex 32)
DATA_ENCRYPTION_KEYS=1:$(openssl rand -base64 32 | tr -d '\n')
ADMIN_ALLOWED_IPS=
TRUST_PROXY=0
SMS_PROVIDER=file
PAYMENT_PROVIDER=sandbox
SMS_FILE_PATH=/tmp/gvidon-demo-sms.log
S3_ENDPOINT=http://localhost:8333
S3_BUCKET=gvidon-dev
S3_ACCESS_KEY_ID=gvidon-dev
S3_SECRET_ACCESS_KEY=gvidon-dev-password
S3_FORCE_PATH_STYLE=1
TELEGRAM_PROVIDER=off
WEBPUSH_PROVIDER=off
ENV
fi
set -a; . "./$ENV_FILE"; set +a

pnpm install --frozen-lockfile

echo "Жду базу…"
for _ in $(seq 1 60); do
  docker compose exec -T db pg_isready -U gvidon >/dev/null 2>&1 && break
  sleep 2
done
pnpm db:deploy

echo "Жду хранилище…"
for _ in $(seq 1 60); do
  pnpm --filter @gvidon/web s3:init >/dev/null 2>&1 && break
  sleep 2
done
pnpm --filter @gvidon/web s3:init

pnpm --filter @gvidon/web build
pnpm --filter @gvidon/web demo:seed
echo "Готово. Сайт запустится автоматически."
