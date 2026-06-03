# Esqueleto de infraestructura. NO está completo: cada recurso se rellena en su
# fase del ROADMAP. El objetivo aquí es fijar la estructura, providers y módulos
# para que `terraform init` funcione y el equipo sepa dónde va cada cosa.

terraform {
  required_version = ">= 1.7"
  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 6.0"
    }
  }
  # backend "gcs" { bucket = "telco-rag-tfstate"; prefix = "infra" }  # activar en T-003
}

provider "google" {
  project = var.project_id
  region  = var.serving_region
}

# --- APIs necesarias (T-003) ---
resource "google_project_service" "apis" {
  for_each = toset([
    "run.googleapis.com",
    "eventarc.googleapis.com",
    "discoveryengine.googleapis.com", # Vertex AI Search
    "dialogflow.googleapis.com",      # Conversational Agents
    "storage.googleapis.com",
    "secretmanager.googleapis.com",
    "bigquery.googleapis.com",
    "compute.googleapis.com",         # LB + Cloud Armor
    "redis.googleapis.com",           # Memorystore
    "artifactregistry.googleapis.com",
  ])
  service            = each.value
  disable_on_destroy = false
}

# --- Bucket de conocimiento (Fase 2, T-202) ---
resource "google_storage_bucket" "kb" {
  name                        = var.kb_bucket
  location                    = var.kb_location
  uniform_bucket_level_access = true
  versioning { enabled = true } # permite revertir contenido publicado
}

# --- BigQuery dataset para analítica/Looker (Fase 5, T-501) ---
resource "google_bigquery_dataset" "analytics" {
  dataset_id = var.bq_dataset
  location   = var.kb_location
}

# Recursos por completar en sus fases:
# - Cloud Run: chat-bff, kb-sync, ingestion           (T-302 / T-204 / T-201) -> cloud_run.tf
# - Eventarc trigger GCS -> kb-sync                     (T-203)
# - Vertex AI Search Data Store + Dialogflow CX agent   (T-301)
# - Global HTTPS LB + Cloud Armor (geo EC / IP empresa) (T-401/T-402) -> armor.tf
# - Memorystore Redis                                   (Fase 1)
# - Workload Identity Federation para GitHub Actions    (T-004) -> wif.tf
