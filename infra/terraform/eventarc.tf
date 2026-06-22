# El Service Agent de Eventarc necesita su rol antes de crear triggers.
# Crearlo explícitamente evita el error de "permisos no propagados".
resource "google_project_service_identity" "eventarc" {
  provider   = google-beta
  project    = var.project_id
  service    = "eventarc.googleapis.com"
  depends_on = [google_project_service.apis]
}

resource "google_project_iam_member" "eventarc_agent" {
  project = var.project_id
  role    = "roles/eventarc.serviceAgent"
  member  = "serviceAccount:${google_project_service_identity.eventarc.email}"
}

# La SA que usa el trigger (kb-sync) necesita poder RECIBIR los eventos.
resource "google_project_iam_member" "kb_sync_event_receiver" {
  project = var.project_id
  role    = "roles/eventarc.eventReceiver"
  member  = "serviceAccount:${google_service_account.kb_sync.email}"
}

# Eventarc: cuando se finaliza un objeto en el bucket de conocimiento → kb-sync.
# Da la frescura casi-real-time del RAG (ADR-0003).
resource "google_eventarc_trigger" "gcs_to_kbsync" {
  name     = "gcs-to-kbsync"
  location = var.region

  matching_criteria {
    attribute = "type"
    value     = "google.cloud.storage.object.v1.finalized"
  }
  matching_criteria {
    attribute = "bucket"
    value     = google_storage_bucket.kb.name
  }

  destination {
    cloud_run_service {
      service = google_cloud_run_v2_service.kb_sync.name
      region  = var.region
      path    = "/"
    }
  }

  service_account = google_service_account.kb_sync.email

  depends_on = [
    google_project_service.apis,
    google_project_iam_member.gcs_pubsub_publisher,
    google_project_iam_member.eventarc_agent,
    google_project_iam_member.kb_sync_event_receiver,
  ]
}

# Eventarc: cuando se BORRA un objeto del bucket → kb-sync purga el documento del índice.
# Eventarc exige un trigger por tipo de evento, así que el borrado va aparte del "finalized".
# Sin esto, eliminar un documento NO lo quita del Data Store (queda fantasma en el RAG).
resource "google_eventarc_trigger" "gcs_to_kbsync_deleted" {
  name     = "gcs-to-kbsync-deleted"
  location = var.region

  matching_criteria {
    attribute = "type"
    value     = "google.cloud.storage.object.v1.deleted"
  }
  matching_criteria {
    attribute = "bucket"
    value     = google_storage_bucket.kb.name
  }

  destination {
    cloud_run_service {
      service = google_cloud_run_v2_service.kb_sync.name
      region  = var.region
      path    = "/"
    }
  }

  service_account = google_service_account.kb_sync.email

  depends_on = [
    google_project_service.apis,
    google_project_iam_member.gcs_pubsub_publisher,
    google_project_iam_member.eventarc_agent,
    google_project_iam_member.kb_sync_event_receiver,
  ]
}
