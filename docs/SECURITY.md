# Seguridad — Chatbot RAG Telco

Defensa en profundidad. Cada capa asume que la anterior puede fallar.

## 1. Modelo de amenazas (qué nos preocupa)

| Amenaza | Mitigación principal | Dónde |
|---|---|---|
| Bot agota el presupuesto (runaway cost) | Tope **3000 turnos/día global** + **10/sesión**; budget alerts | `chat-bff/budget.ts`, GCP Budgets |
| Abuso / scraping del chat | Rate-limit **10/min sesión, 20/min IP** + rate-based ban en Armor | `ratelimit.ts`, `armor.tf` |
| Prompt injection / jailbreak | Heurísticas + grounding "solo corpus" en CX | `promptGuard.ts`, config CX |
| Robo de credenciales desde el cliente | Cero secretos en el widget; todo por BFF | ADR-0004 |
| Acceso no autorizado a la ingesta | Allow-list IP empresa + IAP | `armor.tf`, IAP |
| Tráfico fuera de Ecuador | Geo-fence `EC` en Cloud Armor | `armor.tf` |
| Daño a la web del cliente | Shadow DOM, sin globals, CSP/SRI | `apps/widget` |
| Fuga de PII en logs | No loguear cuerpos crudos; hashear IDs de sesión | `chat-bff` audit |
| Llaves long-lived en CI | Workload Identity Federation | `.github/workflows` |

## 2. Capa por capa

### Widget (navegador)
- **Shadow DOM** para aislar DOM y CSS de la página anfitriona (no la rompe ni la lee).
- Sin secretos. Solo recibe un **token de sesión de corta vida** del BFF.
- Snippet con `defer` + **SRI** recomendado. CORS estricto.
- Recomendar al cliente una **CSP** que permita solo nuestro origen para el widget.

### Chat BFF (Cloud Run) — núcleo crítico
- `/session`: emite token **HMAC** firmado, con expiración y ligado a `Origin`.
- `ratelimit.ts`: límites por sesión e IP (Redis); 429 al exceder.
- `budget.ts`: **kill-switch** — corta antes de llamar a Dialogflow si se superan
  los topes. El tope global diario protege el presupuesto aunque falle todo lo demás.
- `promptGuard.ts`: filtra patrones de inyección/jailbreak y contenido abusivo.
- Validación de input (longitud, charset) con Zod. Sin `eval`, sin construir prompts con string concatenation insegura.
- Auditoría a BigQuery **sin** PII cruda (hash de sesión, no texto sensible).

### Borde (Cloud Armor + LB) — ver ADR-0005
- Policy A (público): geo EC, WAF OWASP, rate-based ban.
- Policy B (ingesta): allow-list IP empresa + IAP.

### IAM / secretos
- Una **service account por servicio**, permisos mínimos (principio de menor privilegio).
- Secretos en **Secret Manager**; en local en `.env` (nunca commiteado).
- CI sin llaves: **Workload Identity Federation**.
- `gitleaks` en pre-commit y CI para evitar secretos en el repo.

## 3. Controles automáticos en el pipeline

- **`/security-review`** (Claude) sobre los cambios antes de cerrar Fase 4 y go-live.
- **Dependency scanning** (`pnpm audit` / Dependabot).
- **SAST**: `semgrep` en CI.
- **Secret scanning**: `gitleaks`.
- **Container scanning**: Artifact Registry / Trivy en Fase 6.
- **Tests de seguridad** dedicados: ver `docs/TESTING.md` (sección pentest del widget/BFF).

## 4. Respuesta a incidentes (resumen)

1. **Pico de costo:** budget alert → kill-switch global activa → investigar en Looker.
2. **Abuso detectado:** subir umbral de rate-ban en Armor; banear IP/rango.
3. **Contenido erróneo del bot:** corregir en app de ingesta → re-sync; si es grave,
   despublicar el documento (purge en Vertex).
4. Runbook detallado se completa en Fase 6 (T-603).
