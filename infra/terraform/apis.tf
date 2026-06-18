# Habilita todas las APIs necesarias. disable_on_destroy=false evita romper otros
# recursos si se hace destroy.
resource "google_project_service" "apis" {
  for_each = toset([
    "run.googleapis.com",              # Cloud Run
    "artifactregistry.googleapis.com", # imágenes de contenedor
    "cloudbuild.googleapis.com",       # build de imágenes
    "eventarc.googleapis.com",         # GCS -> kb-sync
    "discoveryengine.googleapis.com",  # Vertex AI Search
    "dialogflow.googleapis.com",       # Conversational Agents
    "storage.googleapis.com",          # GCS
    "firestore.googleapis.com",        # Firestore (usuarios/auditoría/contadores)
    "secretmanager.googleapis.com",    # secretos
    "bigquery.googleapis.com",         # analítica -> Looker
    "compute.googleapis.com",          # Load Balancer + Cloud Armor
    "iap.googleapis.com",              # IAP para la ingesta
    "iam.googleapis.com",
    "iamcredentials.googleapis.com",   # WIF
    "sts.googleapis.com",              # WIF
    "pubsub.googleapis.com",           # Eventarc usa Pub/Sub por detrás
  ])
  service            = each.value
  disable_on_destroy = false
}
