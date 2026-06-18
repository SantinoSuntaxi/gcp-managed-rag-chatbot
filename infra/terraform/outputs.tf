# Valores útiles tras el apply (para configurar el CI, el DNS, etc.)

output "kb_bucket" {
  value       = google_storage_bucket.kb.name
  description = "Bucket del conocimiento."
}

output "data_store_id" {
  value       = google_discovery_engine_data_store.kb.data_store_id
  description = "ID del Data Store de Vertex AI Search."
}

output "dialogflow_agent_id" {
  value       = google_discovery_engine_chat_engine.bot.chat_engine_metadata[0].dialogflow_agent
  description = "Agente Dialogflow CX creado por la App de Chat (lo usa el chat-bff)."
}

output "chat_bff_url" {
  value       = google_cloud_run_v2_service.chat_bff.uri
  description = "URL interna de Cloud Run del chat-bff (público solo vía LB)."
}

output "ingestion_url" {
  value       = google_cloud_run_v2_service.ingestion.uri
  description = "URL interna de Cloud Run de la ingesta."
}

output "artifact_registry" {
  value       = "${var.region}-docker.pkg.dev/${var.project_id}/containers"
  description = "Ruta del Artifact Registry para las imágenes."
}

output "lb_ip" {
  value       = length(google_compute_global_address.lb) > 0 ? google_compute_global_address.lb[0].address : "n/a (sin dominios configurados)"
  description = "IP pública del Load Balancer (apunta tu DNS aquí)."
}

# Para el archivo de GitHub Actions (secrets WIF_PROVIDER y WIF_SERVICE_ACCOUNT)
output "wif_provider" {
  value       = google_iam_workload_identity_pool_provider.github.name
  description = "WIF provider para GitHub Actions (secret WIF_PROVIDER)."
}

output "deployer_sa" {
  value       = google_service_account.deployer.email
  description = "SA del deployer para GitHub Actions (secret WIF_SERVICE_ACCOUNT)."
}
