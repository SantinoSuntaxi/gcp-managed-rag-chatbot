# Cloud Armor — NÚCLEO CRÍTICO (ADR-0005). Geo EC para el chat público;
# allow-list de IPs de la empresa para la ingesta. Revisar `terraform plan`
# manualmente antes de aplicar cambios aquí.

# --- Policy A: widget/BFF público, solo Ecuador + WAF + rate-ban ---
resource "google_compute_security_policy" "public_chat" {
  name = "telco-rag-public-chat"

  # Solo Ecuador.
  rule {
    action   = "allow"
    priority = 1000
    match {
      expr { expression = "origin.region_code == 'EC'" }
    }
    description = "Permitir solo tráfico desde Ecuador"
  }

  # Rate-based ban por IP (anti-DDoS / scraping).
  rule {
    action   = "rate_based_ban"
    priority = 2000
    match {
      versioned_expr = "SRC_IPS_V1"
      config { src_ip_ranges = ["*"] }
    }
    rate_limit_options {
      conform_action = "allow"
      exceed_action  = "deny(429)"
      enforce_on_key = "IP"
      rate_limit_threshold {
        count        = 100
        interval_sec = 60
      }
      ban_duration_sec = 600
    }
    description = "Banear IPs que superan el umbral"
  }

  # Deny por defecto (lo que no es EC).
  rule {
    action   = "deny(403)"
    priority = 2147483647
    match {
      versioned_expr = "SRC_IPS_V1"
      config { src_ip_ranges = ["*"] }
    }
    description = "Default deny"
  }

  # TODO(T-401): añadir reglas WAF preconfiguradas OWASP (sqli, xss, lfi, rce).
}

# --- Policy B: app de ingesta, solo IPs de la empresa ---
resource "google_compute_security_policy" "ingestion" {
  name = "telco-rag-ingestion"

  rule {
    action   = "allow"
    priority = 1000
    match {
      versioned_expr = "SRC_IPS_V1"
      config { src_ip_ranges = var.company_public_ips }
    }
    description = "Permitir solo IPs públicas de la empresa"
  }

  rule {
    action   = "deny(403)"
    priority = 2147483647
    match {
      versioned_expr = "SRC_IPS_V1"
      config { src_ip_ranges = ["*"] }
    }
    description = "Default deny (sin VPN: el control es la allow-list + IAP)"
  }
  # IAP se configura sobre el backend de ingesta (defensa en profundidad).
}
