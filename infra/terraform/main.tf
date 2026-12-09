# «Царь Гвидон» в Яндекс Облаке (ru-central1 — данные в России, 152-ФЗ).
# Сеть без публичных адресов у базы, бакет с шифрованием KMS, секреты в Lockbox,
# сайт в Serverless Containers за API Gateway с доменом и сертификатом, таймер раз в минуту.
# Как применить — infra/README.md.

terraform {
  required_version = ">= 1.6"
  required_providers {
    yandex = {
      source  = "yandex-cloud/yandex"
      version = ">= 0.130"
    }
    random = {
      source  = "hashicorp/random"
      version = ">= 3.6"
    }
    archive = {
      source  = "hashicorp/archive"
      version = ">= 2.4"
    }
  }
}

provider "yandex" {
  cloud_id  = var.cloud_id
  folder_id = var.folder_id
  zone      = "ru-central1-a"
}

locals {
  name  = "gvidon-${var.env}"
  zones = ["ru-central1-a", "ru-central1-b", "ru-central1-d"]
  labels = {
    project = "gvidon"
    env     = var.env
  }
}

# ── Сеть ─────────────────────────────────────────────────────────────────────
resource "yandex_vpc_network" "main" {
  name   = local.name
  labels = local.labels
}

# Выход в интернет из приватной сети (SMS-шлюз, ЮKassa, Telegram) — через NAT-шлюз
resource "yandex_vpc_gateway" "nat" {
  name = "${local.name}-nat"
  shared_egress_gateway {}
}

resource "yandex_vpc_route_table" "nat" {
  name       = "${local.name}-rt"
  network_id = yandex_vpc_network.main.id
  static_route {
    destination_prefix = "0.0.0.0/0"
    gateway_id         = yandex_vpc_gateway.nat.id
  }
}

resource "yandex_vpc_subnet" "main" {
  for_each       = toset(local.zones)
  name           = "${local.name}-${each.key}"
  zone           = each.key
  network_id     = yandex_vpc_network.main.id
  route_table_id = yandex_vpc_route_table.nat.id
  v4_cidr_blocks = ["10.${10 + index(local.zones, each.key)}.0.0/24"]
  labels         = local.labels
}

resource "yandex_vpc_security_group" "db" {
  name       = "${local.name}-db"
  network_id = yandex_vpc_network.main.id
  ingress {
    description    = "PostgreSQL только из своей сети"
    protocol       = "TCP"
    port           = 6432
    v4_cidr_blocks = [for s in yandex_vpc_subnet.main : s.v4_cidr_blocks[0]]
  }
  egress {
    protocol       = "ANY"
    v4_cidr_blocks = ["0.0.0.0/0"]
  }
}

# ── Ключи и сервисные аккаунты ───────────────────────────────────────────────
resource "yandex_kms_symmetric_key" "main" {
  name              = "${local.name}-key"
  default_algorithm = "AES_256"
  rotation_period   = "8760h" # ротация раз в год
  labels            = local.labels
  lifecycle {
    prevent_destroy = true
  }
}

# Сайт: читает свои секреты, свой бакет, расшифровывает ключом KMS. Больше ничего.
resource "yandex_iam_service_account" "web" {
  name        = "${local.name}-web"
  description = "Сайт: Lockbox (чтение), бакет медиа, KMS"
}

# Выкладка из GitHub: публикует образы, разворачивает ревизии, вызывает миграции
resource "yandex_iam_service_account" "deployer" {
  name        = "${local.name}-deployer"
  description = "GitHub Actions: Container Registry, Serverless Containers"
}

# Таймер: вызывает функцию cron
resource "yandex_iam_service_account" "cron" {
  name        = "${local.name}-cron"
  description = "Таймер раз в минуту → функция cron"
}

# Бакет: статический ключ для S3 API (сайт ходит в Object Storage по S3)
resource "yandex_iam_service_account" "storage" {
  name        = "${local.name}-storage"
  description = "Ключ S3 для бакета медиа"
}

resource "yandex_iam_service_account_static_access_key" "storage" {
  service_account_id = yandex_iam_service_account.storage.id
  description        = "S3-доступ сайта к бакету ${local.name}-media"
}

resource "yandex_resourcemanager_folder_iam_member" "storage_editor" {
  folder_id = var.folder_id
  role      = "storage.editor"
  member    = "serviceAccount:${yandex_iam_service_account.storage.id}"
}

resource "yandex_kms_symmetric_key_iam_binding" "use" {
  symmetric_key_id = yandex_kms_symmetric_key.main.id
  role             = "kms.keys.encrypterDecrypter"
  members = [
    "serviceAccount:${yandex_iam_service_account.web.id}",
    "serviceAccount:${yandex_iam_service_account.storage.id}",
    "serviceAccount:${yandex_iam_service_account.cron.id}",
    "serviceAccount:${yandex_iam_service_account.crm.id}",
  ]
}

resource "yandex_resourcemanager_folder_iam_member" "deployer" {
  for_each  = toset(["container-registry.images.pusher", "serverless.containers.editor", "serverless.containers.invoker", "iam.serviceAccounts.user"])
  folder_id = var.folder_id
  role      = each.key
  member    = "serviceAccount:${yandex_iam_service_account.deployer.id}"
}

resource "yandex_resourcemanager_folder_iam_member" "web_registry" {
  folder_id = var.folder_id
  role      = "container-registry.images.puller"
  member    = "serviceAccount:${yandex_iam_service_account.web.id}"
}

resource "yandex_resourcemanager_folder_iam_member" "cron_invoker" {
  folder_id = var.folder_id
  role      = "functions.functionInvoker"
  member    = "serviceAccount:${yandex_iam_service_account.cron.id}"
}

# ── Хранилище фото и документов ──────────────────────────────────────────────
resource "yandex_storage_bucket" "media" {
  access_key = yandex_iam_service_account_static_access_key.storage.access_key
  secret_key = yandex_iam_service_account_static_access_key.storage.secret_key
  bucket     = "${local.name}-media"
  max_size   = 107374182400 # 100 ГБ
  anonymous_access_flags {
    read        = false
    list        = false
    config_read = false
  }
  versioning {
    enabled = true
  }
  server_side_encryption_configuration {
    rule {
      apply_server_side_encryption_by_default {
        kms_master_key_id = yandex_kms_symmetric_key.main.id
        sse_algorithm     = "aws:kms"
      }
    }
  }
  lifecycle_rule {
    id      = "old-versions"
    enabled = true
    noncurrent_version_expiration {
      days = 30
    }
  }
  depends_on = [yandex_resourcemanager_folder_iam_member.storage_editor, yandex_kms_symmetric_key_iam_binding.use]
}

# ── База данных ──────────────────────────────────────────────────────────────
resource "random_password" "db" {
  length  = 32
  special = false
}

resource "yandex_mdb_postgresql_cluster" "main" {
  name                = local.name
  environment         = var.env == "prod" ? "PRODUCTION" : "PRESTABLE"
  network_id          = yandex_vpc_network.main.id
  security_group_ids  = [yandex_vpc_security_group.db.id]
  deletion_protection = true
  labels              = local.labels

  config {
    version = 16
    resources {
      resource_preset_id = var.db_preset
      disk_type_id       = "network-ssd"
      disk_size          = var.db_disk_gb
    }
    backup_window_start {
      hours   = 0
      minutes = 30
    }
    backup_retain_period_days = 14
    performance_diagnostics {
      enabled                      = true
      sessions_sampling_interval   = 60
      statements_sampling_interval = 600
    }
    postgresql_config = {
      max_connections            = 200
      log_min_duration_statement = 1000
    }
  }

  maintenance_window {
    type = "WEEKLY"
    day  = "MON"
    hour = 3
  }

  dynamic "host" {
    for_each = var.env == "prod" ? local.zones : [local.zones[0]]
    content {
      zone             = host.value
      subnet_id        = yandex_vpc_subnet.main[host.value].id
      assign_public_ip = false
    }
  }
}

resource "yandex_mdb_postgresql_user" "app" {
  cluster_id = yandex_mdb_postgresql_cluster.main.id
  name       = "gvidon"
  password   = random_password.db.result
  conn_limit = 150
}

# Отдельный пользователь базы для CRM: права выдаёт packages/db/prisma/crm-grants.sql при каждой выкладке миграций
resource "random_password" "crm_db" {
  length  = 40
  special = false
}

resource "yandex_mdb_postgresql_user" "crm" {
  cluster_id = yandex_mdb_postgresql_cluster.main.id
  name       = "gvidon_crm"
  password   = random_password.crm_db.result
  conn_limit = 30
  permission {
    database_name = yandex_mdb_postgresql_database.app.name
  }
}

resource "yandex_mdb_postgresql_database" "app" {
  cluster_id = yandex_mdb_postgresql_cluster.main.id
  name       = "gvidon"
  owner      = yandex_mdb_postgresql_user.app.name
  lc_collate = "C.UTF-8"
  lc_type    = "C.UTF-8"
  extension {
    name = "postgis"
  }
  extension {
    name = "btree_gist"
  }
  extension {
    name = "citext"
  }
  extension {
    name = "pgcrypto"
  }
  deletion_protection = true
}

# ── Секреты ──────────────────────────────────────────────────────────────────
resource "random_password" "otp_pepper" {
  length = 48
}
resource "random_password" "session" {
  length = 48
}
resource "random_password" "cron" {
  length  = 48
  special = false
}
resource "random_bytes" "data_key" {
  length = 32
}

locals {
  db_host = "c-${yandex_mdb_postgresql_cluster.main.id}.rw.mdb.yandexcloud.net"
  # Секреты, которые создаём сами; ключи внешних сервисов (SMS, ЮKassa, Telegram) добавляются в тот же секрет руками
  generated = {
    # Пул Prisma — 5 соединений на экземпляр сайта (до 16 запросов одновременно): 25 экземпляров в пик укладываются в conn_limit 150
    DATABASE_URL         = "postgresql://${yandex_mdb_postgresql_user.app.name}:${random_password.db.result}@${local.db_host}:6432/${yandex_mdb_postgresql_database.app.name}?sslmode=verify-full&connection_limit=5&pool_timeout=20"
    OTP_PEPPER           = random_password.otp_pepper.result
    SESSION_SECRET       = random_password.session.result
    DATA_ENCRYPTION_KEYS = "1:${random_bytes.data_key.base64}"
    CRON_SECRET          = random_password.cron.result
    S3_ACCESS_KEY_ID     = yandex_iam_service_account_static_access_key.storage.access_key
    S3_SECRET_ACCESS_KEY = yandex_iam_service_account_static_access_key.storage.secret_key
  }
  external = { for k, v in var.external_secrets : k => v if v != "" }
}

resource "yandex_lockbox_secret" "app" {
  name                = "${local.name}-app"
  kms_key_id          = yandex_kms_symmetric_key.main.id
  deletion_protection = true
  labels              = local.labels
}

resource "yandex_lockbox_secret_version" "app" {
  secret_id = yandex_lockbox_secret.app.id
  dynamic "entries" {
    for_each = merge(local.generated, local.external)
    content {
      key        = entries.key
      text_value = entries.value
    }
  }
}

resource "yandex_lockbox_secret_iam_binding" "read" {
  secret_id = yandex_lockbox_secret.app.id
  role      = "lockbox.payloadViewer"
  members = [
    "serviceAccount:${yandex_iam_service_account.web.id}",
    "serviceAccount:${yandex_iam_service_account.cron.id}",
  ]
}

# ── Образы и контейнеры ──────────────────────────────────────────────────────
resource "yandex_container_registry" "main" {
  name   = local.name
  labels = local.labels
}

locals {
  plain_env = {
    NODE_ENV            = "production"
    APP_ORIGIN          = "https://${var.domain}"
    TRUST_PROXY         = "1"
    ADMIN_ALLOWED_IPS   = join(",", var.admin_allowed_ips)
    S3_ENDPOINT         = "https://storage.yandexcloud.net"
    S3_BUCKET           = yandex_storage_bucket.media.bucket
    SMS_PROVIDER        = var.sms_provider
    PAYMENT_PROVIDER    = var.payment_provider
    SITE_INDEXABLE      = var.site_indexable ? "1" : "0"
    YANDEX_VERIFICATION = var.yandex_verification
    CRM_ORIGIN          = "https://crm.${var.domain}"
  }
  secret_keys = keys(merge(local.generated, local.external))
}

resource "yandex_serverless_container" "web" {
  name               = "${local.name}-web"
  memory             = 1024
  cores              = 1
  core_fraction      = 100
  concurrency        = 16
  execution_timeout  = "30s"
  service_account_id = yandex_iam_service_account.web.id
  labels             = local.labels

  image {
    url         = var.web_image
    environment = local.plain_env
  }

  dynamic "secrets" {
    for_each = toset(local.secret_keys)
    content {
      id                   = yandex_lockbox_secret.app.id
      version_id           = yandex_lockbox_secret_version.app.id
      key                  = secrets.key
      environment_variable = secrets.key
    }
  }

  connectivity {
    network_id = yandex_vpc_network.main.id
  }

  provision_policy {
    min_instances = var.env == "prod" ? 1 : 0
  }

  # Новые ревизии выкладывает GitHub Actions (infra/deploy/deploy.sh); Terraform не откатывает их назад
  lifecycle {
    ignore_changes = [image]
  }

  depends_on = [yandex_lockbox_secret_iam_binding.read, yandex_resourcemanager_folder_iam_member.web_registry]
}

resource "yandex_serverless_container" "migrate" {
  name               = "${local.name}-migrate"
  memory             = 512
  cores              = 1
  execution_timeout  = "600s"
  service_account_id = yandex_iam_service_account.web.id
  labels             = local.labels

  image {
    url = var.migrate_image
  }

  secrets {
    id                   = yandex_lockbox_secret.app.id
    version_id           = yandex_lockbox_secret_version.app.id
    key                  = "DATABASE_URL"
    environment_variable = "DATABASE_URL"
  }

  connectivity {
    network_id = yandex_vpc_network.main.id
  }

  lifecycle {
    ignore_changes = [image]
  }

  depends_on = [yandex_lockbox_secret_iam_binding.read, yandex_resourcemanager_folder_iam_member.web_registry]
}

# ── Домен, сертификат, шлюз ──────────────────────────────────────────────────
resource "yandex_cm_certificate" "site" {
  name    = "${local.name}-site"
  domains = [var.domain]
  managed {
    challenge_type = "DNS_CNAME"
  }
}

resource "yandex_iam_service_account" "gateway" {
  name        = "${local.name}-gateway"
  description = "API Gateway → контейнер сайта"
}

resource "yandex_resourcemanager_folder_iam_member" "gateway_invoker" {
  folder_id = var.folder_id
  role      = "serverless.containers.invoker"
  member    = "serviceAccount:${yandex_iam_service_account.gateway.id}"
}

resource "yandex_api_gateway" "site" {
  name   = "${local.name}-gw"
  labels = local.labels
  spec = templatefile("${path.module}/gateway.yaml.tftpl", {
    container_id = yandex_serverless_container.web.id
    sa_id        = yandex_iam_service_account.gateway.id
  })
  custom_domains {
    fqdn           = var.domain
    certificate_id = yandex_cm_certificate.site.id
  }
}

# ── CRM: отдельное приложение сотрудников ────────────────────────────────────
# Свой сервисный аккаунт, свой секрет (только строка базы gvidon_crm и ключ сессий), свой адрес crm.<домен>.
locals {
  crm_domain      = "crm.${var.domain}"
  crm_allowed_ips = length(var.crm_allowed_ips) > 0 ? var.crm_allowed_ips : var.admin_allowed_ips
}

resource "random_password" "crm_session" {
  length = 48
}
resource "random_bytes" "crm_data_key" {
  length = 32
}
resource "random_password" "crm_index" {
  length = 48
}

resource "yandex_iam_service_account" "crm" {
  name        = "${local.name}-crm"
  description = "Контейнер CRM: читает только свой секрет"
}

resource "yandex_resourcemanager_folder_iam_member" "crm_registry" {
  folder_id = var.folder_id
  role      = "container-registry.images.puller"
  member    = "serviceAccount:${yandex_iam_service_account.crm.id}"
}

resource "yandex_lockbox_secret" "crm" {
  name                = "${local.name}-crm"
  kms_key_id          = yandex_kms_symmetric_key.main.id
  deletion_protection = true
  labels              = local.labels
}

resource "yandex_lockbox_secret_version" "crm" {
  secret_id = yandex_lockbox_secret.crm.id
  entries {
    key        = "DATABASE_URL"
    text_value = "postgresql://${yandex_mdb_postgresql_user.crm.name}:${random_password.crm_db.result}@${local.db_host}:6432/${yandex_mdb_postgresql_database.app.name}?sslmode=verify-full&connection_limit=3&pool_timeout=20"
  }
  entries {
    key        = "SESSION_SECRET"
    text_value = random_password.crm_session.result
  }
  entries {
    key        = "CRM_DATA_KEYS"
    text_value = "1:${random_bytes.crm_data_key.base64}"
  }
  entries {
    key        = "CRM_INDEX_KEY"
    text_value = random_password.crm_index.result
  }
}

resource "yandex_lockbox_secret_iam_binding" "crm_read" {
  secret_id = yandex_lockbox_secret.crm.id
  role      = "lockbox.payloadViewer"
  members   = ["serviceAccount:${yandex_iam_service_account.crm.id}"]
}

resource "yandex_serverless_container" "crm" {
  name               = "${local.name}-crm"
  memory             = 512
  cores              = 1
  core_fraction      = 100
  concurrency        = 8
  execution_timeout  = "30s"
  service_account_id = yandex_iam_service_account.crm.id
  labels             = local.labels

  image {
    url = var.crm_image
    environment = {
      NODE_ENV        = "production"
      ADMIN_ORIGIN    = "https://${var.domain}"
      CRM_ORIGIN      = "https://${local.crm_domain}"
      CRM_ALLOWED_IPS = join(",", local.crm_allowed_ips)
      TRUST_PROXY     = "1"
    }
  }

  dynamic "secrets" {
    for_each = toset(["DATABASE_URL", "SESSION_SECRET", "CRM_DATA_KEYS", "CRM_INDEX_KEY"])
    content {
      id                   = yandex_lockbox_secret.crm.id
      version_id           = yandex_lockbox_secret_version.crm.id
      key                  = secrets.key
      environment_variable = secrets.key
    }
  }

  connectivity {
    network_id = yandex_vpc_network.main.id
  }

  lifecycle {
    ignore_changes = [image]
  }

  depends_on = [yandex_lockbox_secret_iam_binding.crm_read, yandex_resourcemanager_folder_iam_member.crm_registry]
}

resource "yandex_cm_certificate" "crm" {
  name    = "${local.name}-crm"
  domains = [local.crm_domain]
  managed {
    challenge_type = "DNS_CNAME"
  }
}

resource "yandex_api_gateway" "crm" {
  name   = "${local.name}-crm-gw"
  labels = local.labels
  spec = templatefile("${path.module}/gateway.yaml.tftpl", {
    container_id = yandex_serverless_container.crm.id
    sa_id        = yandex_iam_service_account.gateway.id
  })
  custom_domains {
    fqdn           = local.crm_domain
    certificate_id = yandex_cm_certificate.crm.id
  }
}

# ── Таймер раз в минуту ──────────────────────────────────────────────────────
data "archive_file" "cron" {
  type        = "zip"
  source_dir  = "${path.module}/../cron"
  output_path = "${path.module}/.build/cron.zip"
}

resource "yandex_function" "cron" {
  name               = "${local.name}-cron"
  runtime            = "nodejs22"
  entrypoint         = "index.handler"
  memory             = 128
  execution_timeout  = "30"
  service_account_id = yandex_iam_service_account.cron.id
  user_hash          = data.archive_file.cron.output_sha256
  environment = {
    APP_URL = "https://${var.domain}"
  }
  secrets {
    id                   = yandex_lockbox_secret.app.id
    version_id           = yandex_lockbox_secret_version.app.id
    key                  = "CRON_SECRET"
    environment_variable = "CRON_SECRET"
  }
  content {
    zip_filename = data.archive_file.cron.output_path
  }
  depends_on = [yandex_lockbox_secret_iam_binding.read]
}

resource "yandex_function_trigger" "cron" {
  name = "${local.name}-cron-every-minute"
  timer {
    cron_expression = "* * ? * * *"
  }
  function {
    id                 = yandex_function.cron.id
    service_account_id = yandex_iam_service_account.cron.id
  }
}
