# Providers y backend de estado.
terraform {
  required_version = ">= 1.7"

  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 6.0"
    }
    google-beta = {
      source  = "hashicorp/google-beta"
      version = "~> 6.0"
    }
  }

  # Estado en GCS (recomendado). Crea el bucket UNA vez antes del primer apply:
  #   gcloud storage buckets create gs://TU_PROYECTO-tfstate --location=US
  # Luego descomenta:
  # backend "gcs" {
  #   bucket = "TU_PROYECTO-tfstate"
  #   prefix = "infra"
  # }
}

provider "google" {
  project = var.project_id
  region  = var.region
}

provider "google-beta" {
  project = var.project_id
  region  = var.region
}
