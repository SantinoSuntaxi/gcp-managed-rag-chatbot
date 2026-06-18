# =============================================================================
# Plano de datos: GCS, Firestore, Artifact Registry, BigQuery, Secret Manager.
# =============================================================================

# --- Bucket del conocimiento (contenido del bot + imágenes) ---
resource "google_storage_bucket" "kb" {
  name                        = var.kb_bucket_name
  location                    = var.region
  uniform_bucket_level_access = true
  force_destroy               = false

  versioning {
    enabled = true # permite revertir contenido publicado
  }

  depends_on = [google_project_service.apis]
}

# --- Firestore (usuarios, auditoría, contadores rate-limit/budget) ---
# La location es INMUTABLE: cambiar de región obliga a destruir y recrear la BD.
# deletion_policy=DELETE permite que `terraform destroy` la borre (si no, quedaría
# abandonada y el siguiente apply chocaría con "(default) ya existe").
resource "google_firestore_database" "main" {
  name            = "(default)"
  location_id     = var.region
  type            = "FIRESTORE_NATIVE"
  deletion_policy = "DELETE"

  depends_on = [google_project_service.apis]
}

# TTL para limpiar contadores viejos automáticamente (rate-limit + budget por sesión).
resource "google_firestore_field" "ratelimit_ttl" {
  database   = google_firestore_database.main.name
  collection = "ratelimit"
  field      = "expireAt"
  ttl_config {}
}

resource "google_firestore_field" "budget_session_ttl" {
  database   = google_firestore_database.main.name
  collection = "budget_session"
  field      = "expireAt"
  ttl_config {}
}

# --- Artifact Registry (imágenes de los 3 contenedores) ---
resource "google_artifact_registry_repository" "containers" {
  location      = var.region
  repository_id = "containers"
  format        = "DOCKER"
  description   = "Imágenes de chat-bff, kb-sync e ingestion"

  depends_on = [google_project_service.apis]
}

# --- BigQuery (analítica del chat -> Looker) ---
resource "google_bigquery_dataset" "analytics" {
  dataset_id  = "chat_analytics"
  location    = "US"
  description = "Logs y métricas del chat para Looker"

  depends_on = [google_project_service.apis]
}

# --- Secret Manager (firmas y secretos) ---
resource "google_secret_manager_secret" "session_signing_key" {
  secret_id = "session-signing-key"
  replication {
    auto {}
  }
  depends_on = [google_project_service.apis]
}

resource "google_secret_manager_secret" "auth_secret" {
  secret_id = "auth-secret"
  replication {
    auto {}
  }
  depends_on = [google_project_service.apis]
}

# Las VERSIONES (los valores) se crean fuera de Terraform para no exponerlos en el state:
#   echo -n "$(openssl rand -base64 32)" | gcloud secrets versions add session-signing-key --data-file=-
#   echo -n "$(openssl rand -base64 32)" | gcloud secrets versions add auth-secret --data-file=-

# Permitir que las SAs lean sus secretos
resource "google_secret_manager_secret_iam_member" "bff_session_key" {
  secret_id = google_secret_manager_secret.session_signing_key.id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.chat_bff.email}"
}

resource "google_secret_manager_secret_iam_member" "ingestion_auth_secret" {
  secret_id = google_secret_manager_secret.auth_secret.id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.ingestion.email}"
}
