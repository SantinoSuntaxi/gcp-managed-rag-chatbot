# ADR-0005 — Cloud Armor: geo Ecuador (widget) + allow-list IP (ingesta)

- **Status:** Accepted
- **Fecha:** 2026-06-03
- **Contexto:** El chat debe servirse **solo en Ecuador**. La app de ingesta debe
  ser accesible **solo desde las IPs públicas de la empresa** (sin VPN).

## Decisión

Un **Global HTTPS Load Balancer** con dos backends y dos políticas de **Cloud Armor**:

- **Policy A — widget/BFF (público):**
  - Regla `origin.region_code == 'EC'` → permitir; resto → deny `403`.
  - Reglas WAF preconfiguradas (OWASP: SQLi, XSS, LFI, RCE).
  - **Rate-based ban** por IP (defensa DDoS / scraping).
  - Bot management / reCAPTCHA Enterprise opcional en `/session`.
- **Policy B — ingesta (interno):**
  - Allow-list de rangos de IP públicas de la empresa → permitir; resto → deny.
  - Encima, **IAP** para identidad por usuario (defensa en profundidad: IP + login).

## Por qué

- Geo-fencing a EC reduce drásticamente tráfico abusivo internacional y costo.
- Allow-list de IP en el borde evita exponer la ingesta a internet sin VPN.
- IAP añade identidad: si una IP de la empresa se ve comprometida, aún hay login.

## Consecuencias

- (+) Superficie de ataque mínima; control en el borde (antes de Cloud Run).
- (−) Usuarios legítimos con VPN/roaming fuera de EC verán el chat bloqueado
  (aceptable; el cliente atiende Ecuador). Documentar para soporte.
- (−) Geo por IP no es perfecto (proxies); se complementa con rate-limit del BFF.
- Las IPs de la empresa van en `*.tfvars` (no commiteado) y se revisan en cada plan.

## Notas

- `armor.tf` es **núcleo crítico**: cambios requieren revisión de `terraform plan`.
- Mantener un runbook para actualizar la allow-list cuando la empresa cambie IPs.
