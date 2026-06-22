# CLAUDE.md — Convenciones para asistencia con Claude

> Se carga automáticamente en cada sesión de Claude Code. Codifica las reglas
> del proyecto para que la asistencia sea consistente entre conversaciones.
> Cómo trabajar con Claude y los modelos eficientemente: [docs/CLAUDE_WORKFLOW.md](docs/CLAUDE_WORKFLOW.md).

## Reglas operativas del usuario — PRIORIDAD MÁXIMA (no negociables)

> Dadas explícitamente por el usuario (2026-06-19). Tienen prioridad sobre cualquier
> otra convención de este archivo.

1. **No tocar OTROS proyectos.** Trabajar SOLO en este repo y en el proyecto GCP
   `my-gcp-project`. Nunca modificar otros proyectos GCP ni otros repos/directorios
   de trabajo (p. ej. `chatbot-widget`). Ante la duda, preguntar.
2. **No hacer `git commit` ni `git push` sin autorización explícita del usuario.**
   Preparar los cambios (editar archivos) y ESPERAR el "ok/commitea" antes de commitear.
   **Esto anula** la convención previa de "commit en cada cambio".
3. **Cuidar la integridad del proyecto y de Terraform.** No correr comandos que el
   usuario debe ejecutar (`terraform apply/destroy`, `gcloud ... delete`): solo se los
   propongo. Antes de editar `infra/terraform/`, explicar el impacto y pedir revisar el
   `plan`. Nunca dejar el state ni el código en estado inconsistente/corrupto.

## Contexto del proyecto

- **Producto:** Chatbot RAG para una telco grande en Ecuador. Responde sobre
  productos y procedimientos (internet, TV, telefonía, nube pública/privada).
- **Cliente:** single-tenant (una sola empresa). No diseñar multi-tenant todavía.
- **Motor:** Conversational Agents (Dialogflow CX) + Vertex AI Search Data Store
  sobre un bucket GCS. RAG **gestionado**, no self-hosted.
- **Despliegue:** GCP, contenedores en **Cloud Run**. Dev local en **Docker** (Mac mini).
- **Estado:** ver [ROADMAP.md](ROADMAP.md). Estamos en **Fase 0**.
- **Arquitectura:** ver [ARCHITECTURE.md](ARCHITECTURE.md).

## Stack autorizado

- **Lenguaje:** TypeScript en todo (Node 20+). Monorepo con **pnpm workspaces**.
- **App ingesta:** Next.js (App Router) + **TipTap**. Auth con **Auth.js (NextAuth v5)**
  Credentials + roles; persistencia **Firestore** (emulador en local, gestionado en GCP).
  Ver ADR-0007 (auth) y ADR-0008 (Firestore).
- **Servicios Cloud Run:** **Hono** + TypeScript (`chat-bff`, `kb-sync`).
- **Widget:** JavaScript vanilla con **Shadow DOM** (NO React/Vue/Svelte en el widget).
- **Rate-limit/budget:** contadores en **Firestore** (sin Redis/Memorystore — ADR-0009).
  Sesiones del widget = tokens HMAC stateless (no se guardan).
- **Object storage:** GCS (prod) / fake-gcs-server (local).
- **Analítica:** BigQuery → Looker / Looker Studio.
- **IaC:** Terraform. **CI/CD:** GitHub Actions con Workload Identity Federation.
- **Tests:** Vitest (unit/integración), Playwright (e2e), k6 (carga).

## Workflow obligatorio por tarea

1. **Comprensión:** confirmar entendimiento, preguntar ante ambigüedad.
2. **Plan:** describir pasos antes de escribir código (usa plan mode si es grande).
3. **ADR si aplica:** decisiones arquitectónicas se documentan ANTES del código en `docs/adr/`.
4. **Implementación:** siguiendo todas las reglas de este archivo.
5. **Tests:** mínimo unit + integración; e2e/seguridad/carga cuando aplique.
6. **Documentación:** README del paquete, ARCHITECTURE.md si afecta arquitectura.
7. **Verificación local:** `pnpm lint && pnpm typecheck && pnpm test` en verde.
8. **CI:** todos los jobs verdes en la PR.
9. **ROADMAP.md:** marcar la tarea ✅ con link al PR/commit.
10. **Resumen:** qué se hizo, decisiones, cómo verificar, qué falta.

## Reglas de código

- **No comentarios obvios.** Solo cuando el WHY no es derivable del código.
- **No abstracciones prematuras** ni código muerto. Borrar lo que no se usa.
- **Error handling solo en bordes** (input usuario, APIs externas GCP).
- **Conventional Commits** obligatorio: `feat(bff): add session token`, `docs(adr): add ADR-0007`, etc.
- **TypeScript estricto** (`strict: true`). Sin `any` salvo justificación en comentario.

## Reglas de seguridad (no negociables)

- ❌ El widget/navegador **nunca** llama a Dialogflow/Vertex directo. Todo por el BFF.
- ❌ **Ningún secreto en el cliente** ni en el repo. Secretos → Secret Manager / `.env` local.
- ❌ **Sin llaves long-lived de service account** en CI. Solo Workload Identity Federation.
- ✅ Todo endpoint público pasa por **rate-limit + presupuesto** antes de llamar a una API que cobra.
- ✅ Todo cambio que toque auth, sesiones, Cloud Armor o budget requiere test que lo cubra.
- Ver [docs/SECURITY.md](docs/SECURITY.md).

## Núcleo crítico — archivos protegidos

Antes de modificarlos: decirlo explícitamente, correr sus tests ANTES y DESPUÉS,
no tocarlos como "limpieza" incidental.

| Archivo | Por qué | Test que debe seguir verde |
|---|---|---|
| `services/chat-bff/src/session.ts` | Emisión/validación de sesión del widget | `vitest run security` |
| `services/chat-bff/src/budget.ts` | Kill-switch de costos (anti-runaway) | ⚠️ sin test propio aún — agregar uno antes de tocarlo (regla de seguridad arriba) |
| `services/chat-bff/src/ratelimit.ts` | Anti-abuso por sesión/IP | ⚠️ sin test propio aún — agregar uno antes de tocarlo |
| `services/chat-bff/src/promptGuard.ts` | Defensa prompt-injection | `vitest run security` |
| `services/kb-sync/src/import.ts` | Integridad del Data Store (calidad RAG) | `vitest run import` |
| `infra/terraform/armor.tf` | Geo EC + allow-list IPs empresa | `terraform validate` + plan revisado |

## Lo que NO se hace

- ❌ Multi-tenant (es single-tenant; no añadir complejidad especulativa).
- ❌ RAG self-hosted / vector DB propia (usamos Vertex AI Search gestionado).
- ❌ Frameworks pesados en el widget.
- ❌ Llamar a APIs GCP que cobran sin pasar por rate-limit + budget.
- ❌ Imágenes `latest` en prod (pinear por SHA en Fase 6).
- ❌ Saltarse tests o documentación "por velocidad".

## Registro de cambios arquitectónicos (obligatorio)

| Tipo de cambio | Qué actualizar |
|---|---|
| Nuevo servicio/contenedor | `docker-compose.yml` + `ARCHITECTURE.md` + ADR |
| Nuevo recurso GCP | `infra/terraform/` + `ARCHITECTURE.md` |
| Nuevo endpoint | README del servicio + `ROADMAP.md` |
| Variable de entorno nueva | `.env.example` con comentario |
| Decisión con tradeoffs no obvios | ADR en `docs/adr/` |
| Lección aprendida (algo costó/sorprendió) | `docs/LECCIONES_APRENDIDAS.md` |

**Regla de oro:** quien llegue al repo en 6 meses debe entender qué se hizo,
cuándo, por qué y cómo revertirlo leyendo solo `ROADMAP.md` + `docs/adr/`.
