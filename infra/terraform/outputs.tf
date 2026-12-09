output "registry_id" {
  description = "→ GitHub: переменная YC_REGISTRY_ID"
  value       = yandex_container_registry.main.id
}

output "web_container_id" {
  description = "→ GitHub: переменная YC_WEB_CONTAINER_ID"
  value       = yandex_serverless_container.web.id
}

output "migrate_container_id" {
  description = "→ GitHub: переменная YC_MIGRATE_CONTAINER_ID"
  value       = yandex_serverless_container.migrate.id
}

output "deployer_service_account_id" {
  description = "Создайте для него авторизованный ключ → GitHub: секрет YC_SA_JSON_CREDENTIALS"
  value       = yandex_iam_service_account.deployer.id
}

output "web_service_account_id" {
  description = "→ GitHub: переменная YC_WEB_SA_ID"
  value       = yandex_iam_service_account.web.id
}

output "network_id" {
  description = "→ GitHub: переменная YC_NETWORK_ID"
  value       = yandex_vpc_network.main.id
}

output "lockbox_secret_id" {
  description = "→ GitHub: переменная YC_LOCKBOX_SECRET_ID"
  value       = yandex_lockbox_secret.app.id
}

output "bucket" {
  value = yandex_storage_bucket.media.bucket
}

output "gateway_domain" {
  description = "Служебный адрес шлюза (для проверки до переключения DNS)"
  value       = yandex_api_gateway.site.domain
}

output "certificate_challenges" {
  description = "CNAME-записи для выпуска сертификата — добавьте у регистратора домена"
  value       = yandex_cm_certificate.site.challenges
}

output "crm_container_id" {
  description = "→ GitHub: переменная YC_CRM_CONTAINER_ID"
  value       = yandex_serverless_container.crm.id
}

output "crm_service_account_id" {
  description = "→ GitHub: переменная YC_CRM_SA_ID"
  value       = yandex_iam_service_account.crm.id
}

output "crm_lockbox_secret_id" {
  description = "→ GitHub: переменная YC_CRM_LOCKBOX_SECRET_ID"
  value       = yandex_lockbox_secret.crm.id
}

output "crm_certificate_challenges" {
  description = "CNAME-записи для сертификата crm.<домен>"
  value       = yandex_cm_certificate.crm.challenges
}

output "crm_gateway_domain" {
  description = "Служебный адрес шлюза CRM: на него CNAME для crm.<домен>"
  value       = yandex_api_gateway.crm.domain
}
