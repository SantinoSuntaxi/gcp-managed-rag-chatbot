# ROADMAP / TASKS — Chatbot RAG Telco

> Control de tareas por fases. Marca cada tarea ✅ con fecha y link al commit/PR.
> Cada fase cierra con un tag (`v0.1.0`, `v0.2.0`, ...) y CI verde.
> Formato de cierre de tarea al final del documento.

## Fase 0 — Fundamentos y scaffold ⏳ (actual)

- [x] **T-001** Definir arquitectura y decisiones (ARCHITECTURE.md + ADRs 0001–0006).
- [x] **T-002** Scaffold monorepo (pnpm), docker-compose local, CLAUDE.md, guías.
- [ ] **T-003** Crear proyecto GCP `telco-rag-dev` + habilitar APIs + `terraform init`.
- [ ] **T-004** Configurar Workload Identity Federation para GitHub Actions.
- [ ] **T-005** CI base verde (lint, typecheck, unit, build de imágenes).

## Fase 1 — BFF + Widget (mock del agente)

- [ ] **T-101** `chat-bff`: endpoint `/session` (emite token HMAC firmado, ligado a origen).
- [ ] **T-102** `chat-bff`: middleware rate-limit por sesión/IP (Redis).
- [ ] **T-103** `chat-bff`: módulo `budget` (kill-switch turnos por sesión + global diario).
- [ ] **T-104** `chat-bff`: `promptGuard` (heurísticas anti prompt-injection).
- [ ] **T-105** `chat-bff`: `/chat` con cliente Dialogflow **mock** + SSE streaming.
- [ ] **T-106** `widget`: Shadow DOM, snippet de 1 línea, conexión SSE, manejo de sesión.
- [ ] **T-107** E2E (Playwright): página de prueba → widget → BFF mock. Tests de seguridad del widget.

## Fase 2 — Ingesta + sincronización

- [x] **T-201** `apps/ingestion`: Next.js + TipTap, **Auth.js + Prisma/Postgres**, login,
      roles EDITOR/ADMIN, página de documentos (editor + lista del bucket) y página
      de administración (usuarios + auditoría). ADR-0007. Corre en Docker local.
- [x] **T-202** Ingesta: exportar contenido a GCS (HTML + metadata JSON); ping a
      `kb-sync` en local para simular Eventarc y probar el pipeline completo.
- [ ] **T-203** `kb-sync`: handler Eventarc real (object finalized/deleted) en GCP.
- [ ] **T-204** `kb-sync`: `import.ts` → Vertex AI Search `documents.import` / `purge`.
- [x] **T-205** Persistencia de la ingesta migrada **Postgres → Firestore** (emulador local).
      ADR-0008. Motivo: costo/volumen. Redis se mantiene para rate-limit/budget del BFF.
- [ ] **T-205b** Tests integración con emulador Firestore + fake-gcs + mock Vertex.
- [ ] **T-207** Reglas de seguridad de Firestore + service accounts mínimas en GCP.
- [ ] **T-206** Versionado de contenido en bucket (ya activado en Terraform) expuesto en la UI.

## Fase 3 — Conversational Agents real (el chatbot responde)

> Objetivo: que el widget, hablando solo con el BFF, obtenga respuestas reales del
> Data Store. Todo probado en local primero (BFF apuntando a Dialogflow real).

- [ ] **T-301** Crear agente Dialogflow CX + Data Store handler.
      1. `gcloud services enable dialogflow.googleapis.com`
      2. `gcloud beta dialogflow cx agents create` (cáscara del agente)
      3. Consola web: conectar el Data Store `my-kb-datastore_0000000000000`
      4. Consola web: probar con "¿cuánto cuesta el plan de fibra?"
      5. Exportar la config del agente a JSON y versionar en `infra/dialogflow/`
- [ ] **T-302** `chat-bff`: implementar `DialogflowCxClient` real en `dialogflow.ts`
      (`streamingDetectIntent`), conmutable por `APP_MODE`. Dar al SA del BFF el rol
      `roles/dialogflow.client`.
- [ ] **T-303** `chat-bff`: completar el cliente Dialogflow → mapear `responseMessages`
      a fragmentos SSE + extraer citaciones del Data Store.
- [ ] **T-304** `widget`: conectar al BFF (`/session` + `/chat` SSE), render de la
      respuesta + citaciones. Probar en una página HTML de prueba en local.
- [ ] **T-305** Tests de contrato contra el proyecto real (nightly, no en cada PR).

## Fase 4 — Exposición pública segura (Cloud Run + Cloud Armor + CDN)

> Objetivo: servir el chatbot al mundo (solo Ecuador) con todo el control de abuso
> y costo. El widget queda como 1 línea de `<script>` para el cliente.

- [ ] **T-401** Desplegar `chat-bff` a **Cloud Run** (región cercana a Ecuador).
      Memorystore Redis (tier Standard, HA) para sesiones/rate-limit/budget.
      Variables reales: `BUDGET_MAX_TURNS_PER_DAY_GLOBAL=3000`, `BUDGET_MAX_TURNS_PER_SESSION=10`,
      `RATE_LIMIT_PER_IP_PER_MIN=20`. Secretos en Secret Manager.
- [ ] **T-402** **Global HTTPS LB + Cloud Armor Policy A** delante del BFF:
      geo `EC`, WAF OWASP, rate-based ban por IP (anti-DDoS), (opcional reCAPTCHA en `/session`).
- [ ] **T-403** **Cloud CDN** para servir `widget.js` (build de `apps/widget`).
      Recomendar al cliente el snippet con **SRI** + `defer`.
- [ ] **T-404** **Cloud Armor Policy B** (allow-list IPs empresa) + **IAP** para la app de ingesta.
- [ ] **T-405** **Budget alerts** de GCP + acción de kill-switch automática.
- [ ] **T-406** Security review (`/security-review`) + pentest del widget y BFF
      (sesión caducada/manipulada, rate-limit, budget, prompt-injection, CORS/origin).

## Fase 5 — Observabilidad y Looker

- [ ] **T-501** `chat-bff`: sink de auditoría por turno a BigQuery (sin PII).
- [ ] **T-502** Dashboards Looker Studio: negocio (preguntas, deflexión) + seguridad (abuso, costo).
- [ ] **T-503** Alertas: presupuesto GCP + métricas de abuso → acción de kill-switch.

## Fase 6 — Hardening, carga y go-live

- [ ] **T-601** Pin de imágenes por SHA, escaneo de vulnerabilidades, mínimos de IAM revisados.
- [ ] **T-602** Pruebas de carga k6 (validar rate-limit y budget bajo presión).
- [ ] **T-603** Runbook de operación + rollback + DR. Go-live.

---

## Formato de cierre de tarea

```
### T-NNN — Nombre ✅ YYYY-MM-DD
Commit/PR: <link>
Qué se hizo: 1–3 líneas
Archivos nuevos/cambiados: ruta + propósito
Recursos GCP: si aplica (Terraform module/resource)
Variables de entorno: nuevas + default
Decisiones: ADR si corresponde
Cómo verificar: comando(s)
Cómo revertir: pasos
```
