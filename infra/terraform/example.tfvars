# Скопируйте в staging.tfvars (он в .gitignore) и заполните. Ключи внешних сервисов сюда не пишите —
# передавайте через переменную окружения TF_VAR_external_secrets (см. infra/README.md).
cloud_id          = "b1g..."
folder_id         = "b1g..."
env               = "staging"
domain            = "staging.gvidon.ru"
admin_allowed_ips = ["203.0.113.10/32"]
web_image         = "cr.yandex/<registry>/gvidon-web:<sha>"
migrate_image     = "cr.yandex/<registry>/gvidon-migrate:<sha>"
crm_image         = "cr.yandex/<registry>/gvidon-crm:<sha>"
sms_provider      = "smsaero"
payment_provider  = "yookassa"
