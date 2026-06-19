# =============================================================================
# Service Accounts por servicio (mínimo privilegio). En Cloud Run cada servicio
# usa SU propia SA adjunta — sin archivos de llave (a diferencia del demo local).
# =============================================================================

# --- chat-bff: llama a Dialogflow + lee/escribe contadores en Firestore ---
resource "google_service_account" "chat_bff" {
  account_id   = "chat-bff"
  display_name = "chat-bff (BFF del widget)"
}

resource "google_project_iam_member" "chat_bff_dialogflow" {
  project = var.project_id
  role    = "roles/dialogflow.client"
  member  = "serviceAccount:${google_service_account.chat_bff.email}"
}

resource "google_project_iam_member" "chat_bff_firestore" {
  project = var.project_id
  role    = "roles/datastore.user"
  member  = "serviceAccount:${google_service_account.chat_bff.email}"
}

# --- kb-sync: lee GCS + importa al Data Store de Vertex AI Search ---
resource "google_service_account" "kb_sync" {
  account_id   = "kb-sync"
  display_name = "kb-sync (sync a Vertex AI Search)"
}

resource "google_project_iam_member" "kb_sync_discovery" {
  project = var.project_id
  role    = "roles/discoveryengine.editor"
  member  = "serviceAccount:${google_service_account.kb_sync.email}"
}

resource "google_storage_bucket_iam_member" "kb_sync_bucket" {
  bucket = google_storage_bucket.kb.name
  role   = "roles/storage.objectAdmin"
  member = "serviceAccount:${google_service_account.kb_sync.email}"
}

# --- ingestion: escribe contenido a GCS + usuarios/auditoría en Firestore ---
resource "google_service_account" "ingestion" {
  account_id   = "ingestion"
  display_name = "ingestion (editor TipTap)"
}

resource "google_project_iam_member" "ingestion_firestore" {
  project = var.project_id
  role    = "roles/datastore.user"
  member  = "serviceAccount:${google_service_account.ingestion.email}"
}

resource "google_storage_bucket_iam_member" "ingestion_bucket" {
  bucket = google_storage_bucket.kb.name
  role   = "roles/storage.objectAdmin"
  member = "serviceAccount:${google_service_account.ingestion.email}"
}

# Solo-lectura del Data Store: el editor consulta si un doc ya se indexó (feedback al usuario).
resource "google_project_iam_member" "ingestion_discovery_viewer" {
  project = var.project_id
  role    = "roles/discoveryengine.viewer"
  member  = "serviceAccount:${google_service_account.ingestion.email}"
}

# Eventarc (GCS -> kb-sync) necesita que la SA de GCS pueda publicar a Pub/Sub.
# depends_on difiere la lectura hasta que la API de storage esté habilitada.
data "google_storage_project_service_account" "gcs" {
  depends_on = [google_project_service.apis]
}

resource "google_project_iam_member" "gcs_pubsub_publisher" {
  project = var.project_id
  role    = "roles/pubsub.publisher"
  member  = "serviceAccount:${data.google_storage_project_service_account.gcs.email_address}"
}
