# =============================================================================
# Los 3 servicios de Cloud Run. En el primer apply usan una imagen placeholder;
# el CI/CD (GitHub Actions) las reemplaza con las imágenes reales.
#
# ingress:
#   - ingestion y chat-bff: internal-and-cloud-load-balancing (solo accesibles vía
#     el Load Balancer + Cloud Armor; la URL *.run.app NO queda pública).
#   - kb-sync: internal (solo lo invoca Eventarc).
# =============================================================================

locals {
  image_repo = "${var.region}-docker.pkg.dev/${var.project_id}/containers"
}

# --- chat-bff (BFF del widget) ---
resource "google_cloud_run_v2_service" "chat_bff" {
  name     = "chat-bff"
  location = var.region
  ingress  = "INGRESS_TRAFFIC_INTERNAL_LOAD_BALANCER"

  template {
    service_account = google_service_account.chat_bff.email
    scaling { max_instance_count = 10 }

    containers {
      image = var.placeholder_image # CI/CD lo reemplaza por ${local.image_repo}/chat-bff
      ports { container_port = 8080 }

      env {
        name  = "APP_MODE"
        value = "gcp"
      }
      env {
        name  = "GCP_PROJECT_ID"
        value = var.project_id
      }
      env {
        name  = "GOOGLE_CLOUD_PROJECT"
        value = var.project_id
      }
      env {
        name  = "DIALOGFLOW_AGENT_ID"
        value = google_discovery_engine_chat_engine.bot.chat_engine_metadata[0].dialogflow_agent
      }
      env {
        name  = "DIALOGFLOW_LOCATION"
        value = var.search_location
      }
      env {
        name  = "WIDGET_ALLOWED_ORIGINS"
        value = var.widget_allowed_origins
      }
      env {
        name  = "BUDGET_MAX_TURNS_PER_DAY_GLOBAL"
        value = "3000"
      }
      env {
        name  = "BUDGET_MAX_TURNS_PER_SESSION"
        value = "10"
      }
      env {
        name = "SESSION_SIGNING_KEY"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.session_signing_key.secret_id
            version = "latest"
          }
        }
      }
    }
  }

  # El placeholder no entiende estas envs; ignora cambios de imagen (los hace el CI).
  lifecycle { ignore_changes = [template[0].containers[0].image] }
  depends_on = [google_project_service.apis]
}

# --- kb-sync (Eventarc -> Vertex AI Search) ---
resource "google_cloud_run_v2_service" "kb_sync" {
  name     = "kb-sync"
  location = var.region
  ingress  = "INGRESS_TRAFFIC_INTERNAL_ONLY"

  template {
    service_account = google_service_account.kb_sync.email
    scaling { max_instance_count = 5 }

    containers {
      image = var.placeholder_image
      ports { container_port = 8080 }

      env {
        name  = "APP_MODE"
        value = "gcp"
      }
      env {
        name  = "GCP_PROJECT_ID"
        value = var.project_id
      }
      env {
        name  = "VERTEX_DATASTORE_ID"
        value = google_discovery_engine_data_store.kb.data_store_id
      }
      env {
        name  = "VERTEX_DATASTORE_LOCATION"
        value = var.search_location
      }
      env {
        name  = "INGESTION_GCS_PREFIX"
        value = "content/"
      }
    }
  }

  lifecycle { ignore_changes = [template[0].containers[0].image] }
  depends_on = [google_project_service.apis]
}

# --- ingestion (panel interno TipTap) ---
resource "google_cloud_run_v2_service" "ingestion" {
  name     = "ingestion"
  location = var.region
  ingress  = "INGRESS_TRAFFIC_INTERNAL_LOAD_BALANCER"

  template {
    service_account = google_service_account.ingestion.email
    scaling { max_instance_count = 3 }

    containers {
      image = var.placeholder_image
      ports { container_port = 3000 }

      env {
        name  = "GOOGLE_CLOUD_PROJECT"
        value = var.project_id
      }
      env {
        name  = "KB_BUCKET"
        value = google_storage_bucket.kb.name
      }
      env {
        name  = "KB_SYNC_URL"
        value = google_cloud_run_v2_service.kb_sync.uri
      }
      env {
        name  = "ADMIN_EMAIL"
        value = var.admin_email
      }
      env {
        name = "AUTH_SECRET"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.auth_secret.secret_id
            version = "latest"
          }
        }
      }
    }
  }

  lifecycle { ignore_changes = [template[0].containers[0].image] }
  depends_on = [google_project_service.apis]
}

# Permitir que la SA de kb-sync sea invocada por Eventarc; e ingestion/chat solo vía LB.
resource "google_cloud_run_v2_service_iam_member" "kb_sync_invoker" {
  name     = google_cloud_run_v2_service.kb_sync.name
  location = var.region
  role     = "roles/run.invoker"
  member   = "serviceAccount:${google_service_account.kb_sync.email}"
}
