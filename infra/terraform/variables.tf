variable "cloud_id" {
  description = "ID облака (консоль → облако → идентификатор)"
  type        = string
}

variable "folder_id" {
  description = "ID каталога, например gvidon-staging"
  type        = string
}

variable "env" {
  description = "staging или prod: в prod база в трёх зонах и тёплый экземпляр сайта"
  type        = string
  default     = "staging"
  validation {
    condition     = contains(["staging", "prod"], var.env)
    error_message = "env: staging или prod."
  }
}

variable "domain" {
  description = "Домен сайта, например staging.gvidon.ru"
  type        = string
}

variable "admin_allowed_ips" {
  description = "Сети, из которых открыта админка (офис, VPN), CIDR"
  type        = list(string)
  validation {
    condition     = length(var.admin_allowed_ips) > 0
    error_message = "Админка должна быть ограничена хотя бы одной сетью."
  }
}

variable "web_image" {
  description = "Первый образ сайта (дальше ревизии выкладывает GitHub Actions)"
  type        = string
}

variable "migrate_image" {
  description = "Первый образ миграций"
  type        = string
}

variable "db_preset" {
  description = "Класс хостов PostgreSQL"
  type        = string
  default     = "s3-c2-m8"
}

variable "db_disk_gb" {
  description = "Размер диска базы, ГБ"
  type        = number
  default     = 20
}

variable "sms_provider" {
  description = "smsaero или smsru (в боевом режиме console/file запрещены)"
  type        = string
  default     = "smsaero"
}

variable "payment_provider" {
  description = "test | sandbox | yookassa"
  type        = string
  default     = "test"
}

variable "external_secrets" {
  description = "Ключи внешних сервисов (SMS_LOGIN, SMS_API_KEY, SMS_SENDER, YOOKASSA_SHOP_ID, YOOKASSA_SECRET_KEY, TELEGRAM_*, WEBPUSH_*). Передавайте через TF_VAR_external_secrets или файл вне репозитория — не коммитьте."
  type        = map(string)
  default     = {}
  sensitive   = true
}

variable "site_indexable" {
  description = "Открыть сайт для поисковиков (robots.txt и meta robots). До запуска — false."
  type        = bool
  default     = false
}

variable "yandex_verification" {
  description = "Код подтверждения из Яндекс Вебмастера (meta yandex-verification). Не секрет."
  type        = string
  default     = ""
}

variable "crm_image" {
  description = "Первый образ CRM (дальше ревизии выкладывает GitHub Actions)"
  type        = string
}

variable "crm_allowed_ips" {
  description = "Сети сотрудников для CRM (CIDR). Пусто — те же, что у админки"
  type        = list(string)
  default     = []
}
