# Chatbot RAG Telco — GCP Conversational Agents

Chatbot que responde sobre productos y procedimientos de una telco en Ecuador.
RAG **gestionado** en GCP: el conocimiento vive en un bucket GCS, se indexa en
**Vertex AI Search**, y **Conversational Agents (Dialogflow CX)** genera las
respuestas. Se embebe en la web del cliente vía un **widget propio**, y el
personal del cliente mantiene el contenido desde una **app de ingesta (TipTap)**.

## Mapa del repo

| Ruta | Qué es |
|---|---|
| [`apps/ingestion`](apps/ingestion) | App interna Next.js + TipTap. Sube contenido a GCS. Solo IPs de la empresa. |
| [`apps/widget`](apps/widget) | Widget JS (Shadow DOM) embebible en la web del cliente. |
| [`services/chat-bff`](services/chat-bff) | BFF (Hono). Sesiones, rate-limit, presupuesto, prompt-guard, Dialogflow, SSE. |
| [`services/kb-sync`](services/kb-sync) | Eventarc → import a Vertex AI Search (frescura casi real-time). |
| [`infra/terraform`](infra/terraform) | Infra como código (Cloud Run, Armor, LB, Data Store, IAM, BQ). |
| [`docs/`](docs) | ADRs, seguridad, testing, workflow con Claude, lecciones aprendidas. |

## Documentos clave

- **📐 Referencia técnica (fuente única de contexto):** [docs/REFERENCIA_TECNICA.md](docs/REFERENCIA_TECNICA.md)
- **Arquitectura:** [ARCHITECTURE.md](ARCHITECTURE.md)
- **Plan de trabajo:** [ROADMAP.md](ROADMAP.md)
- **Convenciones (Claude):** [CLAUDE.md](CLAUDE.md)
- **Cómo trabajar con Claude/modelos sin quemar tokens:** [docs/CLAUDE_WORKFLOW.md](docs/CLAUDE_WORKFLOW.md)
- **Seguridad:** [docs/SECURITY.md](docs/SECURITY.md) · **Testing:** [docs/TESTING.md](docs/TESTING.md)
- **📘 Manual de arquitectura (cliente + técnico):** [docs/MANUAL_ARQUITECTURA.md](docs/MANUAL_ARQUITECTURA.md)
- **📗 Manual de implementación (desplegar con Terraform):** [docs/MANUAL_IMPLEMENTACION.md](docs/MANUAL_IMPLEMENTACION.md)
- **Costos GCP (estimado + análisis):** [docs/COSTOS.md](docs/COSTOS.md)
- **Cómo funciona el pipeline:** [docs/PIPELINE_COMO_FUNCIONA.md](docs/PIPELINE_COMO_FUNCIONA.md)
- **Setup GCP:** [docs/GCP_SETUP.md](docs/GCP_SETUP.md) · **Comandos GCP:** [docs/COMANDOS_GCP.md](docs/COMANDOS_GCP.md)
- **Estado actual / retomar:** [docs/ESTADO_ACTUAL.md](docs/ESTADO_ACTUAL.md)
- **Lecciones aprendidas:** [docs/LECCIONES_APRENDIDAS.md](docs/LECCIONES_APRENDIDAS.md)

## Desarrollo local (Mac mini)

Requisitos: Docker, pnpm, Node 20+.

```bash
cp .env.example .env        # ajusta valores locales
pnpm install
docker compose up           # fake-gcs + firestore + chat-bff + kb-sync + ingestion
```

- Ingesta: http://localhost:3002
- BFF (health): http://localhost:8080/healthz
- En local NO se usan servicios GCP reales: GCS→fake-gcs, Dialogflow/Vertex→mock.

Verificación previa a PR:

```bash
pnpm lint && pnpm typecheck && pnpm test
```
