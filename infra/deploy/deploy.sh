#!/usr/bin/env bash
# Выкладка новой версии в Serverless Containers: миграции → новая ревизия сайта → новая ревизия CRM.
# Запускается из GitHub Actions (deploy.yml) после публикации образов. Переменные — из настроек репозитория
# (значения выдаёт terraform output). Секреты сайта подключаются из Lockbox по ссылке, сами значения сюда не попадают.
set -euo pipefail

: "${TAG:?}" "${YC_REGISTRY_ID:?}" "${YC_WEB_CONTAINER_ID:?}" "${YC_MIGRATE_CONTAINER_ID:?}" "${YC_WEB_SA_ID:?}" "${YC_NETWORK_ID:?}" "${YC_LOCKBOX_SECRET_ID:?}" "${APP_ORIGIN:?}" "${ADMIN_ALLOWED_IPS:?}" "${S3_BUCKET:?}"
REG="cr.yandex/${YC_REGISTRY_ID}"

# Все ключи последней версии секрета → переменные окружения контейнера с тем же именем
SECRET_VERSION=$(yc lockbox secret get --id "$YC_LOCKBOX_SECRET_ID" --format json | jq -r '.current_version.id')
SECRET_ARGS=()
for key in $(yc lockbox payload get --id "$YC_LOCKBOX_SECRET_ID" --format json | jq -r '.entries[].key'); do
  SECRET_ARGS+=(--secret "id=${YC_LOCKBOX_SECRET_ID},version-id=${SECRET_VERSION},key=${key},environment-variable=${key}")
done

echo "1/4 Миграции базы (и права пользователя CRM — crm-grants.sql)"
yc serverless container revision deploy \
  --container-id "$YC_MIGRATE_CONTAINER_ID" \
  --image "${REG}/gvidon-migrate:${TAG}" \
  --service-account-id "$YC_WEB_SA_ID" \
  --network-id "$YC_NETWORK_ID" \
  --memory 512MB --cores 1 --execution-timeout 600s \
  --secret "id=${YC_LOCKBOX_SECRET_ID},version-id=${SECRET_VERSION},key=DATABASE_URL,environment-variable=DATABASE_URL" >/dev/null
MIGRATE_URL=$(yc serverless container get --id "$YC_MIGRATE_CONTAINER_ID" --format json | jq -r '.url')
IAM=$(yc iam create-token)
HTTP=$(curl -sS -o /tmp/migrate.json -w '%{http_code}' -X POST -H "Authorization: Bearer ${IAM}" --max-time 620 "${MIGRATE_URL%/}/migrate")
jq -r '.log' /tmp/migrate.json | tail -20 || true
[ "$HTTP" = "200" ] || { echo "Миграции не прошли (HTTP $HTTP) — сайт не обновляем"; exit 1; }

echo "2/4 Новая ревизия сайта"
yc serverless container revision deploy \
  --container-id "$YC_WEB_CONTAINER_ID" \
  --image "${REG}/gvidon-web:${TAG}" \
  --service-account-id "$YC_WEB_SA_ID" \
  --network-id "$YC_NETWORK_ID" \
  --memory 1GB --cores 1 --core-fraction 100 --concurrency 16 --execution-timeout 30s \
  --min-instances "${MIN_INSTANCES:-0}" \
  --environment "NODE_ENV=production,APP_ORIGIN=${APP_ORIGIN},TRUST_PROXY=1,ADMIN_ALLOWED_IPS=${ADMIN_ALLOWED_IPS//,/;},S3_ENDPOINT=https://storage.yandexcloud.net,S3_BUCKET=${S3_BUCKET},SMS_PROVIDER=${SMS_PROVIDER:-smsaero},PAYMENT_PROVIDER=${PAYMENT_PROVIDER:-test},SITE_INDEXABLE=${SITE_INDEXABLE:-0},YANDEX_VERIFICATION=${YANDEX_VERIFICATION:-}${CRM_ORIGIN:+,CRM_ORIGIN=${CRM_ORIGIN}}" \
  "${SECRET_ARGS[@]}" >/dev/null

echo "3/4 Новая ревизия CRM"
if [ -n "${YC_CRM_CONTAINER_ID:-}" ]; then
  : "${YC_CRM_SA_ID:?}" "${YC_CRM_LOCKBOX_SECRET_ID:?}" "${CRM_ORIGIN:?}"
  CRM_SECRET_VERSION=$(yc lockbox secret get --id "$YC_CRM_LOCKBOX_SECRET_ID" --format json | jq -r '.current_version.id')
  # yc делит значение --environment по запятым, поэтому сети передаём через «;» (приложение понимает оба разделителя)
  CRM_NETS="${CRM_ALLOWED_IPS:-$ADMIN_ALLOWED_IPS}"
  yc serverless container revision deploy \
    --container-id "$YC_CRM_CONTAINER_ID" \
    --image "${REG}/gvidon-crm:${TAG}" \
    --service-account-id "$YC_CRM_SA_ID" \
    --network-id "$YC_NETWORK_ID" \
    --memory 512MB --cores 1 --core-fraction 100 --concurrency 8 --execution-timeout 30s \
    --environment "NODE_ENV=production" \
    --environment "TRUST_PROXY=1" \
    --environment "ADMIN_ORIGIN=${APP_ORIGIN}" \
    --environment "CRM_ORIGIN=${CRM_ORIGIN}" \
    --environment "CRM_ALLOWED_IPS=${CRM_NETS//,/;}" \
    --secret "id=${YC_CRM_LOCKBOX_SECRET_ID},version-id=${CRM_SECRET_VERSION},key=DATABASE_URL,environment-variable=DATABASE_URL" \
    --secret "id=${YC_CRM_LOCKBOX_SECRET_ID},version-id=${CRM_SECRET_VERSION},key=SESSION_SECRET,environment-variable=SESSION_SECRET" \
    --secret "id=${YC_CRM_LOCKBOX_SECRET_ID},version-id=${CRM_SECRET_VERSION},key=CRM_DATA_KEYS,environment-variable=CRM_DATA_KEYS" \
    --secret "id=${YC_CRM_LOCKBOX_SECRET_ID},version-id=${CRM_SECRET_VERSION},key=CRM_INDEX_KEY,environment-variable=CRM_INDEX_KEY" >/dev/null
else
  echo "CRM ещё не создана в облаке (нет YC_CRM_CONTAINER_ID) — пропускаем"
fi

echo "4/4 Проверка"
for _ in $(seq 1 20); do
  if curl -fsS --max-time 10 "${APP_ORIGIN}/api/health" >/dev/null; then echo "Сайт отвечает: ${APP_ORIGIN}"; exit 0; fi
  sleep 6
done
echo "Сайт не отвечает после выкладки — проверьте журналы контейнера"; exit 1
