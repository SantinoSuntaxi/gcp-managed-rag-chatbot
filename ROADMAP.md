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

## Fase 3 — Conversational Agents real

- [ ] **T-301** Crear agente Dialogflow CX + Data Store handler (Terraform/gcloud).
- [ ] **T-302** `chat-bff`: cliente Dialogflow CX real (`streamingDetectIntent`) detrás de `MODE`.
- [ ] **T-303** Tests de contrato contra proyecto `dev` (nightly, no en cada PR).
- [ ] **T-304** Citaciones/grounding en la respuesta del widget.

## Fase 4 — Seguridad y borde (Cloud Armor)

- [ ] **T-401** Global HTTPS LB + Cloud Armor Policy A (geo EC + WAF + rate bans) para widget/BFF.
- [ ] **T-402** Cloud Armor Policy B (allow-list IPs empresa) + IAP para app de ingesta.
- [ ] **T-402** CDN para servir el widget estático.
- [ ] **T-403** Security review completo (`/security-review`) + pentest del widget y BFF.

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
