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
  # Este ÚNICO data store sirve a DOS engines, así que necesita AMBOS solution types:
  #   - CHAT  → lo EXIGE el chat_engine. Doc del provider (data_store_ids): "All listed
  #             DataStores must be SOLUTION_TYPE_CHAT".
  #   - SEARCH → necesario para colgarle el search_engine con SEARCH_ADD_ON_LLM (la capa
  #             generativa). Sin SEARCH, no se puede activar el LLM y el agente no genera.
  # CHAT-only → "not compatible with search apps" y no genera. SEARCH-only → rompe el chat_engine.
  # (Inmutable/ForceNew: cambiar esto recrea el data store; OK en proyecto nuevo, NO en uno vivo.)
  solution_types = ["SOLUTION_TYPE_CHAT", "SOLUTION_TYPE_SEARCH"]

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

  # El add-on de LLM (search_engine.llm) debe existir ANTES de auto-crear el agente, para que
  # éste herede un data store handler ya con capa generativa. Propagación ~5 min: reduce la
  # ventana inicial de "no genera". El agente auto-creado hereda data_store_ids (one-time).
  depends_on = [google_discovery_engine_search_engine.llm]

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

# =============================================================================
# Add-on de LLM sobre el MISMO telco-kb. APRENDIZAJE (2026-06-20): un agente de Chat solo
# genera si su data store es SOLUTION_TYPE_SEARCH (el SEARCH trae la capa generativa; el
# CHAT no — cae en no-match). Por eso telco-kb lleva CHAT+SEARCH y aquí le colgamos este
# search_engine con SEARCH_ADD_ON_LLM, que enciende lo generativo. El agente (telco-bot,
# auto-creado por el chat_engine sobre telco-kb) genera desde el contenido que mete kb-sync.
# Tier STANDARD (no Enterprise): el add-on de LLM basta. Propagación ~5 min.
# =============================================================================
resource "google_discovery_engine_search_engine" "llm" {
  provider       = google-beta
  engine_id      = "telco-search"
  collection_id  = "default_collection"
  location       = var.search_location
  display_name   = "Telco Search (enciende el LLM)"
  data_store_ids = [google_discovery_engine_data_store.kb.data_store_id]

  search_engine_config {
    search_tier    = "SEARCH_TIER_STANDARD"
    search_add_ons = ["SEARCH_ADD_ON_LLM"]
  }
}
