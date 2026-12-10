# Выкладка в Яндекс Облако

## Целевая схема (тестовый сервер, затем боевой)

```
Пользователь ──HTTPS──▶ Smart Web Security (WAF, защита от DDoS и ботов)
                         ▼
                    API Gateway / Application Load Balancer (TLS, домен)
                         ▼
             Serverless Containers: gvidon-web  ◀── образ из Container Registry
                │            │            │
                ▼            ▼            ▼
   Managed PostgreSQL   Object Storage   Lockbox (секреты) + KMS (ключи)
   (PostGIS, приватная  (приватный бакет,
    сеть, бэкапы+PITR)   шифрование KMS)
```

Все данные хранятся в России (регион ru-central1) — требование 152-ФЗ.

## Что нужно создать владельцу (один раз)

1. **Облако и каталог** на ООО, платёжный аккаунт. Каталог `gvidon-staging`.
2. **Сервисный аккаунт `github-deployer`** с ролями `container-registry.images.pusher` и `serverless.containers.editor`. Создать **авторизованный ключ** (JSON).
3. **Container Registry** — запомнить его ID (`crp…`).
4. В GitHub: Settings → Secrets and variables → Actions:
   - переменная `YC_REGISTRY_ID` = ID реестра;
   - секрет `YC_SA_JSON_CREDENTIALS` = содержимое JSON-ключа.
   - Settings → Environments → создать `staging` (там же можно включить ручное подтверждение выкладки).

Ключ сервисного аккаунта не присылайте в чат — только в секреты GitHub.

После этого каждый зелёный CI на `main` публикует образы `gvidon-web` и `gvidon-migrate`.

## Что подключим следующим шагом (делает разработка)

- Managed PostgreSQL 16 с PostGIS в приватной сети, резервные копии и восстановление на момент времени (PITR), ежемесячная проверка восстановления.
- Бакет Object Storage (приватный, шифрование ключом KMS, версионирование).
- Lockbox: `OTP_PEPPER`, `SESSION_SECRET`, `DATA_ENCRYPTION_KEYS`, ключи S3, SMS-провайдера — передаются в контейнер как переменные окружения.
- Serverless Container `gvidon-web` (сервисный аккаунт с минимальными правами: чтение своих секретов Lockbox и своего бакета).
- Запуск миграций образом `gvidon-migrate` перед выкладкой новой ревизии.
- Smart Web Security перед сайтом; `ADMIN_ALLOWED_IPS` — адреса офиса/VPN.
- Домен и сертификат (Certificate Manager).
- Триггер-таймер раз в минуту: `GET /api/cron/sweep` с заголовком `Authorization: Bearer <CRON_SECRET>` — снимает заявки, которые владелец не подтвердил за 10 минут.

## Переменные окружения контейнера

| Переменная | Откуда | Пример / примечание |
|---|---|---|
| `DATABASE_URL` | Lockbox | `postgresql://…?sslmode=verify-full` |
| `APP_ORIGIN` | конфиг | `https://staging.gvidon.ru` |
| `OTP_PEPPER`, `SESSION_SECRET` | Lockbox | `openssl rand -base64 48` |
| `DATA_ENCRYPTION_KEYS` | Lockbox | `1:<openssl rand -base64 32>` |
| `ADMIN_ALLOWED_IPS` | конфиг | `203.0.113.10/32` |
| `TRUST_PROXY` | конфиг | число доверенных прокси перед приложением: `1` (за балансировщиком). Адрес клиента берётся из `X-Forwarded-For` на этой позиции справа — левые записи клиент может подделать. После выкладки сверить с живым трафиком (журнал безопасности: адреса должны быть клиентскими, а не адресами шлюза) |
| `S3_ENDPOINT` | конфиг | `https://storage.yandexcloud.net` |
| `S3_BUCKET` | конфиг | `gvidon-staging-media` |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Lockbox | статический ключ сервисного аккаунта бакета |
| `SMS_PROVIDER`, `SMS_API_KEY` | Lockbox | после договора с SMS-шлюзом |
| `CRON_SECRET` | Lockbox | `openssl rand -base64 48` |

Сервер не запустится в боевом режиме, если что-то из обязательного не задано или задано небезопасно.

## Telegram-бот для владельцев

1. Создать бота у @BotFather, сохранить токен в Lockbox (`TELEGRAM_BOT_TOKEN`), имя бота — в `TELEGRAM_BOT_USERNAME`.
2. Сгенерировать секрет вебхука: `openssl rand -hex 32` → `TELEGRAM_WEBHOOK_SECRET` в Lockbox.
3. Включить: `TELEGRAM_PROVIDER=api`, перезапустить контейнер.
4. Зарегистрировать вебхук (один раз, с машины администратора; токен и секрет не вставлять в общие чаты):
   `curl -s "https://api.telegram.org/bot$TOKEN/setWebhook" -d url=https://<домен>/api/telegram/webhook -d secret_token=$SECRET -d allowed_updates='["message","callback_query"]'`
5. Проверка: владелец в кабинете нажимает «Подключить Telegram» → «Start» в боте → приходит «Уведомления подключены».
