# Инфраструктура в Яндекс Облаке

Всё описано кодом (Terraform) в `terraform/`. Схема — в `docs/deploy.md`. Данные хранятся в ru-central1 (152-ФЗ).

| Что | Ресурс |
|---|---|
| Сеть без публичных адресов у базы, выход в интернет через NAT | VPC, NAT-шлюз, группа безопасности (5432/6432 только изнутри) |
| База | Managed PostgreSQL 16 (PostGIS, btree_gist, citext, pgcrypto), бэкапы 14 дней + восстановление на момент времени, защита от удаления; в prod — три зоны |
| Фото и документы | Object Storage: приватный бакет, шифрование ключом KMS, версии 30 дней |
| Секреты | Lockbox, зашифрован тем же ключом KMS; читают только сайт и таймер |
| Сайт | Serverless Containers (1 ГБ, 16 запросов на экземпляр, в prod всегда тёплый экземпляр) |
| Миграции | Закрытый контейнер `POST /migrate`, вызывается при выкладке до новой ревизии сайта |
| Домен и HTTPS | API Gateway + сертификат Let's Encrypt (Certificate Manager) |
| Таймер | Функция раз в минуту → `/api/cron/sweep` с секретом |

Сервисные аккаунты с минимальными правами: `web` (секреты, бакет, KMS, загрузка образов), `deployer` (GitHub: публикация образов, ревизии, вызов миграций), `cron`, `gateway`, `storage`.

## Первый запуск (делает владелец облака, ~30 минут)

1. Установить [Terraform](https://developer.hashicorp.com/terraform/install) и [yc](https://yandex.cloud/ru/docs/cli/quickstart), войти: `yc init`.
2. Создать облако и каталог на ООО (консоль), привязать платёжный аккаунт.
3. Первые образы: в GitHub → Actions → Deploy → Run workflow (нужны `YC_REGISTRY_ID` и `YC_SA_JSON_CREDENTIALS`, см. ниже) — или временно любой публичный образ, его заменит первая выкладка.
4. Заполнить `terraform/staging.tfvars` по образцу `example.tfvars`.
5. Ключи внешних сервисов — только через окружение, не в файлах:
   ```bash
   export YC_TOKEN=$(yc iam create-token)
   export TF_VAR_external_secrets='{"SMS_LOGIN":"…","SMS_API_KEY":"…","SMS_SENDER":"GVIDON","YOOKASSA_SHOP_ID":"…","YOOKASSA_SECRET_KEY":"test_…"}'
   cd infra/terraform
   terraform init
   terraform apply -var-file=staging.tfvars
   ```
6. Добавить у регистратора CNAME-записи из `terraform output certificate_challenges` и CNAME домена на `terraform output gateway_domain`.
7. Для сервисного аккаунта `deployer` создать авторизованный ключ (`yc iam key create --service-account-id <deployer_service_account_id> -o key.json`) и положить **содержимое** в GitHub → Settings → Secrets → `YC_SA_JSON_CREDENTIALS`. Файл ключа удалить.
8. GitHub → Settings → Variables (значения из `terraform output`):
   `YC_FOLDER_ID`, `YC_REGISTRY_ID`, `YC_WEB_CONTAINER_ID`, `YC_MIGRATE_CONTAINER_ID`, `YC_WEB_SA_ID`, `YC_NETWORK_ID`, `YC_LOCKBOX_SECRET_ID`, `S3_BUCKET`,
   `APP_ORIGIN` (https://домен), `ADMIN_ALLOWED_IPS`, `SMS_PROVIDER`, `PAYMENT_PROVIDER`, `MIN_INSTANCES` (0 для staging, 1 для prod).

После этого каждый зелёный CI на `main`: образы → миграции → новая ревизия → проверка `/api/health`. Если миграции не прошли, сайт не обновляется.

## Секреты

Генерирует Terraform (пароль базы, `OTP_PEPPER`, `SESSION_SECRET`, `DATA_ENCRYPTION_KEYS`, `CRON_SECRET`, ключ S3) и кладёт в Lockbox. Состояние Terraform содержит эти значения — храните его в защищённом бакете или у владельца, не в репозитории (`*.tfstate` в `.gitignore`).

Ключи внешних сервисов (SMS, ЮKassa, Telegram, Web Push) — через `TF_VAR_external_secrets` или вручную новой версией секрета в консоли Lockbox. В чат и в репозиторий их не присылать.

## ЮKassa

В личном кабинете ЮKassa → Интеграция → HTTP-уведомления: адрес `https://<домен>/api/pay/yookassa`, события `payment.waiting_for_capture`, `payment.succeeded`, `payment.canceled`, `refund.succeeded`. Сначала тестовый магазин (ключ `test_…`), после проверки — боевой (`live_…`).

## Защита от DDoS и ботов

Smart Web Security подключается к API Gateway в консоли (API Gateway → шлюз → «Профиль безопасности»): базовый профиль с Smart Protection в режиме API и капчей для подозрительного трафика. После этого — лимиты запросов на `/api/auth/*`.

## Резервные копии и оповещения

- **Бэкапы базы** — ежедневно, 14 дней, плюс восстановление на любой момент (PITR). Раз в месяц — проверка: `infra/backup/restore-check.sh` восстанавливает последний бэкап во временный кластер, проверяет данные и удаляет кластер. Результат записать в журнал проверок.
- **Оповещения о сбоях** — в служебный чат Telegram: создайте группу, добавьте в неё бота сайта, узнайте id группы и положите в Lockbox как `OPS_ALERT_CHAT_ID`. Сайт пишет туда, если ЮKassa не создала платёж, не прошло списание или возврат, не обработано уведомление, упала задача таймера. Один вид сбоя — не чаще раза в 10 минут; персональных данных в сообщениях нет.
- **Доступность сайта** — в консоли Yandex Monitoring: алерт на ошибки 5xx и время ответа API Gateway, канал уведомлений — тот же Telegram или e-mail.
