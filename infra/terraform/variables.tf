variable "project_id" {
  type        = string
  description = "ID del proyecto GCP (uno por entorno: telco-rag-dev/stg/prod)."
}

variable "serving_region" {
  type        = string
  default     = "southamerica-west1" # cercano a Ecuador para baja latencia
  description = "Región de Cloud Run."
}

variable "kb_bucket" {
  type        = string
  description = "Nombre del bucket de conocimiento."
}

variable "kb_location" {
  type    = string
  default = "US" # Vertex AI Search data stores: global/us/eu — validar disponibilidad
}

variable "bq_dataset" {
  type    = string
  default = "chat_analytics"
}

# IPs públicas de la empresa autorizadas para la app de ingesta (Cloud Armor Policy B).
# Se define en un *.tfvars NO commiteado. Núcleo crítico — ver ADR-0005.
variable "company_public_ips" {
  type        = list(string)
  default     = []
  description = "CIDRs públicos de la empresa con acceso a la app de ingesta."
}
