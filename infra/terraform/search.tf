# =============================================================================
# Vertex AI Search: Data Store (unstructured + metadata) + App de Chat.
# La App de Chat crea por detrás un agente Dialogflow CX cuyo ID se expone como
# output (lo usa el chat-bff). El TUNING del playbook se hace en consola (manual).
# =============================================================================

resource "google_discovery_engine_data_store" "kb" {
  provider          = google-beta
  location          = var.search_location
  data_store_id     = "telco-kb"
  display_name      = "Telco KB"
  industry_vertical = "GENERIC"
  content_config    = "CONTENT_REQUIRED" # documentos no estructurados (HTML/PDF)
  solution_types    = ["SOLUTION_TYPE_CHAT"]

  depends_on = [google_project_service.apis]

  # GCP agrega estos bloques automáticamente; ignorarlos evita que Terraform
  # intente "recrear" el Data Store en cada apply (perdería los documentos).
  lifecycle {
    ignore_changes = [
      document_processing_config,
      advanced_site_search_config,
    ]
  }
}

resource "google_discovery_engine_chat_engine" "bot" {
  provider          = google-beta
  engine_id         = "telco-bot"
  collection_id     = "default_collection"
  location          = var.search_location
  display_name      = "Telco Bot"
  industry_vertical = "GENERIC"
  data_store_ids    = [google_discovery_engine_data_store.kb.data_store_id]

  common_config {
    company_name = "Telco Ecuador"
  }

  chat_engine_config {
    agent_creation_config {
      business             = "Telco Ecuador"
      default_language_code = "es"
      time_zone            = "America/Guayaquil"
    }
  }
}
