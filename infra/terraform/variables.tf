# =============================================================================
# Entradas del proyecto. Copia terraform.tfvars.example a terraform.tfvars y
# rellena con tus valores. terraform.tfvars NO se commitea (está en .gitignore).
# =============================================================================

variable "project_id" {
  type        = string
  description = "ID del proyecto GCP (créalo y enlaza billing antes del primer apply)."
}

variable "region" {
  type        = string
  default     = "us-east1" # co-ubicado con el backend de IA (Vertex/Agents en us/global)
  description = "Región de Cloud Run y recursos regionales."
}

# --- Conocimiento / RAG ---
variable "kb_bucket_name" {
  type        = string
  description = "Nombre global y único del bucket de conocimiento (ej. mi-telco-kb-prod)."
}

variable "search_location" {
  type        = string
  default     = "global" # Vertex AI Search: global | us | eu
  description = "Location del Data Store de Vertex AI Search."
}

# --- Identidad de la app de ingesta ---
variable "admin_email" {
  type        = string
  description = "Correo del admin inicial sembrado en la app de ingesta."
}

# --- Despliegue en 2 fases ---
# false (FASE 1): sin LB ni Cloud Armor. Servicios públicos vía *.run.app para probar.
# true  (FASE 2): LB + Cloud Armor (geo EC + IP empresa) + ingress cerrado. Requiere dominios.
variable "deploy_edge" {
  type    = bool
  default = false
}

# --- Seguridad de borde ---
variable "company_public_ips" {
  type        = list(string)
  default     = []
  description = "CIDRs públicos de la empresa con acceso a la app de ingesta (Cloud Armor)."
}

variable "widget_allowed_origins" {
  type        = string
  default     = ""
  description = "Orígenes permitidos del widget, separados por coma (ej. https://www.telco.com.ec)."
}

variable "chat_domain" {
  type        = string
  default     = ""
  description = "Dominio para el chat-bff (ej. chat.telco.com.ec). Vacío = sin LB/SSL gestionado."
}

variable "ingesta_domain" {
  type        = string
  default     = ""
  description = "Dominio para la app de ingesta (ej. ingesta.telco.com.ec)."
}

# --- CI/CD (Workload Identity Federation) ---
variable "github_repo" {
  type        = string
  default     = "DakyLabs/gcp-chat-rag-stream-data"
  description = "Repositorio GitHub (owner/repo) autorizado a desplegar vía WIF."
}

# --- Imágenes de contenedor ---
# En el primer apply se usa una imagen placeholder; el CI/CD la reemplaza con la real.
variable "placeholder_image" {
  type    = string
  default = "us-docker.pkg.dev/cloudrun/container/hello"
}
