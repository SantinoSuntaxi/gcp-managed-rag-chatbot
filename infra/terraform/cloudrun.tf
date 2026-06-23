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
  # FASE 1 (deploy_edge=false): público vía *.run.app. FASE 2: solo vía LB.
  public_ingress = var.deploy_edge ? "INGRESS_TRAFFIC_INTERNAL_LOAD_BALANCER" : "INGRESS_TRAFFIC_ALL"
}

# --- chat-bff (BFF del widget) ---
resource "google_cloud_run_v2_service" "chat_bff" {
  name                = "chat-bff"
  location            = var.region
  ingress             = local.public_ingress
  deletion_protection = false # permite recrear/actualizar sin bloqueo (ponlo true en prod estable)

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
        name = "DIALOGFLOW_AGENT_ID"
        # chat_engine_metadata.dialogflow_agent es la RUTA completa (projects/.../agents/UUID).
        # El BFF arma la session path con projectLocationAgentSessionPath, que espera SOLO el
        # UUID; con la ruta completa generaba una ruta duplicada y detectIntent fallaba con
        # INVALID_ARGUMENT. regex extrae el último segmento (el ID del agente).
        value = regex("[^/]+$", google_discovery_engine_chat_engine.bot.chat_engine_metadata[0].dialogflow_agent)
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
  name                = "kb-sync"
  location            = var.region
  ingress             = "INGRESS_TRAFFIC_ALL" # protegido por IAM: solo la SA de Eventarc lo invoca
  deletion_protection = false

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
  name                = "ingestion"
  location            = var.region
  ingress             = local.public_ingress
  deletion_protection = false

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
      # El editor consulta el Data Store para confirmar "indexado" tras publicar.
      env {
        name  = "VERTEX_DATASTORE_ID"
        value = google_discovery_engine_data_store.kb.data_store_id
      }
      env {
        name  = "VERTEX_DATASTORE_LOCATION"
        value = var.search_location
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

# kb-sync: lo invoca Eventarc (corre como la SA de kb-sync). NO allUsers.
resource "google_cloud_run_v2_service_iam_member" "kb_sync_invoker" {
  name     = google_cloud_run_v2_service.kb_sync.name
  location = var.region
  role     = "roles/run.invoker"
  member   = "serviceAccount:${google_service_account.kb_sync.email}"
}

# ingestion -> kb-sync: la app llama DIRECTO y AUTENTICADO (OIDC) a kb-sync para PURGAR un
# documento al eliminarlo. Es imprescindible porque, con SOFT-DELETE en el bucket, GCS NO
# dispara OBJECT_DELETE y el trigger Eventarc de borrado nunca corre (ver LECCIONES 2026-06-22
# y apps/ingestion/src/lib/gcs.ts). Sin este binding, borrar un documento lo quita de GCS pero
# NO del Data Store (queda fantasma y el bot lo sigue respondiendo).
resource "google_cloud_run_v2_service_iam_member" "kb_sync_invoker_ingestion" {
  name     = google_cloud_run_v2_service.kb_sync.name
  location = var.region
  role     = "roles/run.invoker"
  member   = "serviceAccount:${google_service_account.ingestion.email}"
}

# chat-bff e ingestion: invocables por el público (allUsers). La AUTENTICACIÓN la
# hace la app (token de sesión / login), no el IAM de Cloud Run. En FASE 2 el acceso
# se filtra además en Cloud Armor (geo EC / IPs empresa).
resource "google_cloud_run_v2_service_iam_member" "chat_bff_public" {
  name     = google_cloud_run_v2_service.chat_bff.name
  location = var.region
  role     = "roles/run.invoker"
  member   = "allUsers"
}

resource "google_cloud_run_v2_service_iam_member" "ingestion_public" {
  name     = google_cloud_run_v2_service.ingestion.name
  location = var.region
  role     = "roles/run.invoker"
  member   = "allUsers"
}
