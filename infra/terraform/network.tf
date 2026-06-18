# =============================================================================
# Load Balancer global + Serverless NEGs + Cloud Armor.
# Solo se crea si se definen los dominios (chat_domain / ingesta_domain).
# Cloud Armor:
#   - chat-bff: geo Ecuador + rate-based ban (anti-DDoS) + default deny.
#   - ingestion: allow-list de IPs de la empresa + default deny (+ IAP aparte).
# =============================================================================

# ── Cloud Armor: política del chat público ──
resource "google_compute_security_policy" "chat" {
  name        = "armor-chat"
  description = "chat-bff: solo Ecuador + anti-DDoS"

  rule {
    action   = "allow"
    priority = 1000
    match {
      expr { expression = "origin.region_code == 'EC'" }
    }
    description = "Permitir solo Ecuador"
  }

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
    description = "Banear IPs que abusan"
  }

  rule {
    action   = "deny(403)"
    priority = 2147483647
    match {
      versioned_expr = "SRC_IPS_V1"
      config { src_ip_ranges = ["*"] }
    }
    description = "Default deny"
  }
}

# ── Cloud Armor: política de la ingesta (IPs de la empresa) ──
resource "google_compute_security_policy" "ingesta" {
  name        = "armor-ingesta"
  description = "ingestion: solo IPs de la empresa"

  rule {
    action   = "allow"
    priority = 1000
    match {
      versioned_expr = "SRC_IPS_V1"
      config { src_ip_ranges = length(var.company_public_ips) > 0 ? var.company_public_ips : ["127.0.0.1/32"] }
    }
    description = "Permitir solo IPs de la empresa"
  }

  rule {
    action   = "deny(403)"
    priority = 2147483647
    match {
      versioned_expr = "SRC_IPS_V1"
      config { src_ip_ranges = ["*"] }
    }
    description = "Default deny"
  }
}

# ── Serverless NEGs (conectan Cloud Run al LB) ──
resource "google_compute_region_network_endpoint_group" "chat" {
  count                 = var.chat_domain != "" ? 1 : 0
  name                  = "neg-chat"
  region                = var.region
  network_endpoint_type = "SERVERLESS"
  cloud_run { service = google_cloud_run_v2_service.chat_bff.name }
}

resource "google_compute_region_network_endpoint_group" "ingesta" {
  count                 = var.ingesta_domain != "" ? 1 : 0
  name                  = "neg-ingesta"
  region                = var.region
  network_endpoint_type = "SERVERLESS"
  cloud_run { service = google_cloud_run_v2_service.ingestion.name }
}

# ── Backend services con Cloud Armor pegado ──
resource "google_compute_backend_service" "chat" {
  count           = var.chat_domain != "" ? 1 : 0
  name            = "be-chat"
  protocol        = "HTTPS"
  security_policy = google_compute_security_policy.chat.id
  backend { group = google_compute_region_network_endpoint_group.chat[0].id }
}

resource "google_compute_backend_service" "ingesta" {
  count           = var.ingesta_domain != "" ? 1 : 0
  name            = "be-ingesta"
  protocol        = "HTTPS"
  security_policy = google_compute_security_policy.ingesta.id
  backend { group = google_compute_region_network_endpoint_group.ingesta[0].id }
  # IAP se activa aquí cuando configures el OAuth consent (ver manual).
  # iap { oauth2_client_id = ...; oauth2_client_secret = ... }
}

# ── IP, certificado SSL gestionado, URL map, proxy y forwarding rule ──
resource "google_compute_global_address" "lb" {
  count = var.chat_domain != "" || var.ingesta_domain != "" ? 1 : 0
  name  = "lb-ip"
}

resource "google_compute_managed_ssl_certificate" "lb" {
  count = var.chat_domain != "" || var.ingesta_domain != "" ? 1 : 0
  name  = "lb-cert"
  managed {
    domains = compact([var.chat_domain, var.ingesta_domain])
  }
}

resource "google_compute_url_map" "lb" {
  count           = var.chat_domain != "" ? 1 : 0
  name            = "lb-urlmap"
  default_service = google_compute_backend_service.chat[0].id

  dynamic "host_rule" {
    for_each = var.ingesta_domain != "" ? [1] : []
    content {
      hosts        = [var.ingesta_domain]
      path_matcher = "ingesta"
    }
  }
  dynamic "path_matcher" {
    for_each = var.ingesta_domain != "" ? [1] : []
    content {
      name            = "ingesta"
      default_service = google_compute_backend_service.ingesta[0].id
    }
  }
}

resource "google_compute_target_https_proxy" "lb" {
  count            = var.chat_domain != "" ? 1 : 0
  name             = "lb-proxy"
  url_map          = google_compute_url_map.lb[0].id
  ssl_certificates = [google_compute_managed_ssl_certificate.lb[0].id]
}

resource "google_compute_global_forwarding_rule" "lb" {
  count                 = var.chat_domain != "" ? 1 : 0
  name                  = "lb-fr"
  target                = google_compute_target_https_proxy.lb[0].id
  ip_address            = google_compute_global_address.lb[0].id
  port_range            = "443"
  load_balancing_scheme = "EXTERNAL_MANAGED"
}
