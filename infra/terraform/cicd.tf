# =============================================================================
# Workload Identity Federation: GitHub Actions despliega SIN llaves long-lived.
# GitHub presenta su token OIDC y GCP lo intercambia por permisos temporales.
# =============================================================================

# Nota: si destruyes y recreas, GCP retiene el pool borrado ~30 días y el ID queda
# reservado ("already exists"). Por eso el sufijo -2 (el viejo se purga solo).
resource "google_iam_workload_identity_pool" "github" {
  workload_identity_pool_id = "github-pool-2"
  display_name              = "GitHub Actions"
  depends_on                = [google_project_service.apis]
}

resource "google_iam_workload_identity_pool_provider" "github" {
  workload_identity_pool_id          = google_iam_workload_identity_pool.github.workload_identity_pool_id
  workload_identity_pool_provider_id = "github-provider"
  display_name                       = "GitHub OIDC"

  attribute_mapping = {
    "google.subject"       = "assertion.sub"
    "attribute.repository" = "assertion.repository"
  }
  # Solo TU repo puede usar este provider.
  attribute_condition = "assertion.repository == '${var.github_repo}'"

  oidc {
    issuer_uri = "https://token.actions.githubusercontent.com"
  }
}

# SA que usa el CI para desplegar (build + deploy a Cloud Run).
resource "google_service_account" "deployer" {
  account_id   = "github-deployer"
  display_name = "GitHub Actions deployer"
}

resource "google_project_iam_member" "deployer_run" {
  project = var.project_id
  role    = "roles/run.admin"
  member  = "serviceAccount:${google_service_account.deployer.email}"
}

resource "google_project_iam_member" "deployer_ar" {
  project = var.project_id
  role    = "roles/artifactregistry.writer"
  member  = "serviceAccount:${google_service_account.deployer.email}"
}

# El deployer puede actuar como las SAs de los servicios al desplegar.
resource "google_service_account_iam_member" "deployer_actas" {
  for_each = toset([
    google_service_account.chat_bff.email,
    google_service_account.kb_sync.email,
    google_service_account.ingestion.email,
  ])
  service_account_id = "projects/${var.project_id}/serviceAccounts/${each.value}"
  role               = "roles/iam.serviceAccountUser"
  member             = "serviceAccount:${google_service_account.deployer.email}"
}

# Permite que GitHub (tu repo) se haga pasar por el deployer.
resource "google_service_account_iam_member" "github_wif" {
  service_account_id = google_service_account.deployer.name
  role               = "roles/iam.workloadIdentityUser"
  member             = "principalSet://iam.googleapis.com/${google_iam_workload_identity_pool.github.name}/attribute.repository/${var.github_repo}"
}
