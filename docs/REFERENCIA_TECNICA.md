# Referencia técnica — Chatbot RAG (fuente única de contexto)

> **Qué es este doc:** el "qué hace cada cosa, dónde vive y con qué contrato". Es la **fuente
> única de contexto** para entender y modificar la aplicación sin romper nada.
>
> **Qué NO es:** no repite la arquitectura conceptual ni el despliegue. Para eso:
> - Arquitectura y principios → [ARCHITECTURE.md](../ARCHITECTURE.md), [MANUAL_ARQUITECTURA.md](MANUAL_ARQUITECTURA.md)
> - Flujo de ingesta en detalle → [PIPELINE_COMO_FUNCIONA.md](PIPELINE_COMO_FUNCIONA.md)
> - Desplegar → [MANUAL_IMPLEMENTACION.md](MANUAL_IMPLEMENTACION.md) (Terraform) · [RUNBOOK_DEPLOY_MANUAL.md](RUNBOOK_DEPLOY_MANUAL.md) (a mano)
> - Decisiones → [adr/](adr/) · Seguridad → [SECURITY.md](SECURITY.md) · Costos → [COSTOS.md](COSTOS.md)

Última actualización: 2026-06-21.

---

## 1. Mapa del sistema

Producto single-tenant: RAG **gestionado** sobre GCP (Conversational Agents / Dialogflow CX +
Vertex AI Search Data Store sobre un bucket GCS). Monorepo pnpm, TypeScript (excepto el widget,
vanilla JS).

| Deployable | Qué es | Stack | Puerto | Ingress |
|---|---|---|---|---|
| `apps/ingestion` | Panel admin para escribir la base de conocimiento | Next.js 15 (App Router), Auth.js v5, TipTap, Firestore | 3000 (local 3002) | Privado (IPs empresa + IAP en Fase 2) |
| `apps/widget` | Widget de chat embebible | Vanilla JS + Shadow DOM cerrado, esbuild | — (CDN) | Público (en la web del cliente) |
| `services/chat-bff` | BFF: única puerta entre el widget y el agente (de pago) | Hono + TS | 8080 | Público (vía LB en Fase 2) |
| `services/kb-sync` | Importa documentos a Vertex AI Search al cambiar el bucket | Hono + TS | 8080 | Interno (solo Eventarc) |

**Dos entornos:**
- **Local (este, para pruebas):** todo emulado o en modo híbrido (`docker-compose.yml`). Sin costo GCP.
- **GCP (producción):** Cloud Run + Vertex + Firestore gestionado, desplegado con Terraform.

Cada servicio alterna comportamiento con **`APP_MODE`** (`local` = mocks/emuladores · `gcp` = real).

---

## 2. Componentes

### 2.1 `apps/ingestion` — panel de ingesta

Next.js 15 (App Router, `output: "standalone"`). El staff escribe/edita documentos; al publicar
exporta **`.html` + `.meta.json`** a GCS, lo que dispara `kb-sync` → Vertex.

**Páginas (`src/app/`):**
| Ruta | Tipo | Qué hace |
|---|---|---|
| `/` | server | Redirige a `/documents`. |
| `/login` | client | Form email+password → `signIn("credentials")`. |
| `/documents` | server (dynamic) | Lista de documentos + editor (dos paneles). `?edit=<slug>&category=<cat>` carga uno. |
| `/admin` | server (dynamic) | **Guard server-side** `role === "ADMIN"`. Usuarios + auditoría + stats. |

**API routes (`src/app/api/`):**
| Ruta | Método | Propósito | Auth |
|---|---|---|---|
| `auth/[...nextauth]` | GET/POST | Endpoints de NextAuth (login, callback, sesión, CSRF). | NextAuth |
| `doc-preview` | GET | `{ html }` de un doc publicado (`category`+`slug`). | sesión (401) |
| `images/[...path]` | GET | **Proxy de imágenes** desde GCS (sin bucket público). `Cache-Control: 3600`. | **ninguna** (depende del edge IP/IAP) |
| `upload-image` | POST | Sube imagen del editor (≤ **5 MB**, solo `image/*`). | sesión (401) |

**Auth (Auth.js / NextAuth v5):** estrategia **JWT**, provider **Credentials**. Config partida en
`auth.config.ts` (edge-safe, para el middleware) y `auth.ts` (Node, con Firestore+bcrypt). Usuarios
en Firestore `users` (**docId = email**, password bcrypt cost 10, rol `EDITOR|ADMIN`). El middleware
(`src/middleware.ts`) exige sesión en todo salvo `/login` y `/api/auth/*`. **Defensa en profundidad:**
las server actions de admin revalidan `role === "ADMIN"` (no se confía en ocultar la UI).

**Editor (TipTap) — `documents/document-editor.tsx`:** extensiones StarterKit, Underline, Link,
Image (`allowBase64:false` → las imágenes se suben, no se inline), Table, CharacterCount. Plantillas
(plan, promoción, precios, manual, faq, libre) que pre-arman H1/H2 para que Vertex haga buen chunking.
Subida de imagen por botón / pegar (Ctrl+V) / arrastrar. **Feedback "indexado" real:** tras publicar,
`waitForIndex` consulta el Data Store hasta **40 veces cada 6 s** comparando `published_at` →
muestra "✅ Indexado" solo cuando *esta* versión llegó (no solo "subido al bucket").

**Módulos (`src/lib/`):** `db.ts` (Firebase Admin, constantes `USERS`/`AUDIT_LOGS`), `roles.ts`,
`audit.ts` (`recordAudit`, append-only, nunca rompe el flujo), `gcs.ts` (escribe/lee el bucket,
ver §6), `datastore.ts` (lee el Data Store para el check de indexado; `docId = sha1(content/<cat>/<slug>.html)`
— **mismo hash que kb-sync**), `actions/documents.ts` (`publishDocument`, `checkIndexed`,
`loadDocument`), `actions/admin.ts` (`createUser`, `updateUser` — **bloquea auto-desactivarse/auto-degradarse**).

### 2.2 `apps/widget` — widget de chat

Todo en `src/widget.js` (un IIFE, vanilla). **Shadow DOM cerrado** (`:host { all: initial }` →
aislado del CSS del host). **Nunca habla con GCP, solo con el BFF.**
- **Embed:** `<script src=".../widget.js" data-bff="https://chat..." defer>`. El BFF se lee de
  `data-bff`; si falta, aborta.
- **Sesión:** `POST {BFF}/session` → token guardado **en memoria** (nunca localStorage/cookie).
- **Enviar:** `POST {BFF}/chat {message, token}` → lee la respuesta **SSE** línea a línea; en **401**
  limpia el token y reintenta una vez. Mensajes con `textContent` (no innerHTML → sin XSS).
- **Build:** `esbuild --bundle --minify` → `dist/widget.js` (al CDN).

### 2.3 `services/chat-bff` — BFF (núcleo de seguridad)

Hono. Única puerta al agente de pago. **Cada turno pasa una tubería de defensa antes de gastar.**

**Endpoints:**
| Método | Ruta | Propósito |
|---|---|---|
| GET | `/healthz` | Liveness `{ ok, mode }`. |
| POST | `/session` | Emite token firmado. Valida `Origin`; rate-limit por IP. → `{ token, ttl }`. |
| POST | `/chat` | Un turno. `{ message, token }` → tubería de defensa → respuesta **SSE**. |

**Tubería de `/chat` (el costo se incurre SOLO al final):**
```
origin → schema(zod) → verifySession → ratelimit(ip + sid) → promptGuard → budget → agente (SSE)
  403       400            401             429                   422          429       200
```
Middleware global: `X-Content-Type-Options: nosniff` + CORS restringido a `WIDGET_ALLOWED_ORIGINS`.
Ver specs exactas en §3 y contrato en §4.

### 2.4 `services/kb-sync` — Eventarc → Vertex

Hono. Disparado por **Eventarc** (CloudEvent de GCS finalize/delete). Importa/purga el documento en
el Data Store.
- `POST /` valida `{bucket, name}` → `classifyEvent` (solo `.html` bajo el prefijo; ignora
  `.meta.json` e imágenes) → `docId = sha1(name)`:
  - **finalized** → `import` (upsert INCREMENTAL).
  - **deleted** → `purge`.
- **`import.ts` es lógica pura** (clasificar, docId, construir JSONL) → testeable sin IO.
- **`vertex.ts` — patrón "dispara y retorna":** lanza `importDocuments` (LRO de minutos) y **NO espera**
  `operation.promise()`; retorna rápido. Si esperara, excedería el ack-deadline de Eventarc →
  **cascada de redelivery** (re-importa el mismo doc en bucle). `purgeDocuments` **sí** se espera.
- Error → **5xx** → Eventarc reintenta con backoff (dead-letter = Fase 4).

---

## 3. Núcleo de seguridad (specs exactas)

> Archivos **protegidos** (ver CLAUDE.md). Cambiarlos exige correr sus tests antes y después.

### `session.ts` — tokens de sesión HMAC stateless
- **Formato:** `<body>.<sig>` donde `body = base64url(JSON{sid, origin, exp})`,
  `sig = base64url(HMAC-SHA256(SESSION_SIGNING_KEY, body))`.
- **`issueSession(origin, now)`:** `sid = randomUUID()`, `exp = now + SESSION_TTL_SECONDS`.
- **`verifySession(token, origin, now)`:** valida firma con `timingSafeEqual` (tiempo constante),
  `exp` (no expirado) y **`origin`** (un token emitido para el sitio A no sirve desde el sitio B).
- **Stateless:** no se guarda nada en Firestore (ADR-0009).

### `ratelimit.ts` — anti-abuso, ventana fija 60s (Firestore)
- `docId = safeId("<key>-<window>")`, `window = floor(now/60)`. La ventana va en el docId → cada
  minuto es un doc nuevo y cada IP/sesión cae en docs distintos (sin contención).
- Transacción atómica incrementa `count`; `allowed = count <= limitPerMin`. `expireAt` para TTL.
- **Claves:** `sess:ip:<ip>` (en `/session`), `ip:<ip>` y `sid:<sid>` (en `/chat`).

### `budget.ts` — kill-switch de costo (Firestore)
- Se evalúa **antes** de llamar a Dialogflow. Dos techos:
  - **Por sesión:** `budget_session/{sid}` > `BUDGET_MAX_TURNS_PER_SESSION` → `session_turns_exceeded`.
  - **Global diario:** `budget_global/{YYYY-MM-DD}` > `BUDGET_MAX_TURNS_PER_DAY_GLOBAL` → `global_daily_exceeded`.
- `bump()` = transacción atómica (`count+1` + `expireAt`).

### `promptGuard.ts` — defensa anti prompt-injection (función pura)
- Rechaza: vacío (`empty`), `length > maxLen` (`too_long`, default **2000**), o match de
  `INJECTION_PATTERNS` (EN+ES: "ignore previous instructions", "olvida las instrucciones",
  "system prompt", "actúa como admin/root", "revela api key/secret", `<script`) → `injection`.
- ⚠️ **Nota:** el schema de `/chat` permite `message` hasta **4000** chars, pero promptGuard corta en
  **2000** → un mensaje de 2001-4000 pasa el schema pero se rechaza como `too_long`. (Intencional como
  doble cota, pero conviene alinear si se cambia el límite.)

### Parámetros (env vars, defaults)
| Var | Default | Controla |
|---|---|---|
| `SESSION_TTL_SECONDS` | 1800 | Vida del token de sesión. |
| `RATE_LIMIT_PER_SESSION_PER_MIN` | 10 | Ráfaga por sesión en `/chat`. |
| `RATE_LIMIT_PER_IP_PER_MIN` | 20 | Ráfaga por IP en `/chat`. |
| `SESSION_CREATE_PER_IP_PER_MIN` | 30 | Tope de creación de sesión por IP. |
| `BUDGET_MAX_TURNS_PER_SESSION` | 10 | Techo de turnos por sesión. |
| `BUDGET_MAX_TURNS_PER_DAY_GLOBAL` | 3000 | **Kill-switch diario global** de costo. |

**Endurecimiento en prod** (`config.ts`, `APP_MODE=gcp`): **no arranca** si `SESSION_SIGNING_KEY`
tiene < 32 chars o es un valor dev conocido → evita desplegar con firma falsificable.

---

## 4. API del chat-bff (contrato)

**`POST /session`** — body vacío. Header `Origin` requerido.
- `200 { token: string, ttl: number }` · `403 origin_not_allowed` · `429 rate_limited`

**`POST /chat`** — `{ message: string(1..4000), token: string(≤2000) }`. Header `Origin`.
- `200` **SSE**: frames `data: <chunk>` por palabra + frame final `event: done`.
- Errores: `403 origin_not_allowed` · `400 bad_request` · `401 invalid_session` ·
  `429 rate_limited` · `422 rejected {reason}` · `429 budget_exceeded {reason}`

**`GET /healthz`** → `200 { ok: true, mode }`.

> Pendiente (TODO T-501): auditar cada turno a BigQuery (sin PII).

---

## 5. Modelo de datos (Firestore)

Las colecciones **no se solapan**: los contadores viven en chat-bff; usuarios/auditoría en ingestion.
IDs saneados con `safeId()` (`[^A-Za-z0-9_-] → _`, máx 200; Firestore no admite `/` en IDs).

| Colección | docId | Shape | Escribe | Lee |
|---|---|---|---|---|
| `users` | email | `{ email, name, passwordHash, role, active, createdAt }` | ingestion (admin/seed) | ingestion (login) |
| `auditLogs` | auto | `{ userId, action, target, detail, createdAt }` append-only | ingestion (`recordAudit`) | ingestion (/admin) |
| `ratelimit` | `safeId(key-window)` | `{ count, expireAt }` ventana 60s | chat-bff | chat-bff |
| `budget_session` | `safeId(sid)` | `{ count, expireAt }` | chat-bff | chat-bff |
| `budget_global` | `safeId(YYYY-MM-DD)` | `{ count, expireAt }` doc único diario | chat-bff | chat-bff |

Los `expireAt` están para una **política TTL de Firestore** que recolecta docs viejos.
Metadata del documento RAG (sidecar `.meta.json` → `structData` en Vertex):
`{ slug, title, category, product?, tags?, price?, currency?, valid_from?, valid_until?, author?, published_at? }`.

---

## 6. Flujos end-to-end

### 6.1 Ingesta de contenido (editor → bot puede responder)
1. **Editor → GCS:** `publishDocument` → `saveContent` escribe `content/<cat>/<slug>.meta.json`
   **primero**, luego `.html` (orden deliberado: kb-sync se dispara con el `.html` y lee el
   `.meta.json` hermano; al revés habría carrera). Estampa `published_at`.
2. **GCS → kb-sync:** en GCP, Eventarc (finalize) → `POST /` de kb-sync. En local, `pingKbSync` POSTea
   un CloudEvent sintético a `KB_SYNC_URL`.
3. **kb-sync → Vertex:** `classifyEvent` → `docId = sha1(path)` → lee `.meta.json` → construye JSONL
   `{ id, structData, content:{ uri: gs://…html } }` → `importDocuments(INCREMENTAL)` (upsert solo de
   ese doc, **sin esperar el LRO**). Vertex descarga el `.html`, lo chunkea e indexa.
4. **Vertex → editor (confirmación):** `indexedPublishedAt` GETea el doc por el **mismo sha1** y compara
   `published_at` → el editor muestra "✅ Indexado" cuando *esta* versión llegó.

Recursos Vertex (`search.tf`): un Data Store `telco-kb` (CHAT+SEARCH) + chat_engine `telco-bot`
(auto-crea el agente CX) + search_engine `telco-search` con `SEARCH_ADD_ON_LLM` (**esto enciende lo
generativo** — ver LECCIONES_APRENDIDAS).

### 6.2 Chat (usuario → respuesta)
Widget `POST /session` → token. Widget `POST /chat {message, token}` → tubería (§2.3 / §3) → si pasa,
`detectIntent` a Dialogflow CX usando `session.sid` como sessionId (contexto multi-turno) → respuesta
**streameada palabra a palabra** como SSE → el widget la pinta con efecto "escribiendo".

---

## 7. Variables de entorno (inventario)

Secretos 🔑 → Secret Manager (prod) / `.env` local. Plantilla: [.env.example](../.env.example).

**chat-bff** (validadas en `config.ts`, fail-fast): `APP_MODE`, `BFF_PORT` (8080),
`GOOGLE_CLOUD_PROJECT`, `GCP_PROJECT_ID`, `WIDGET_ALLOWED_ORIGINS`, `SESSION_SIGNING_KEY` 🔑,
`SESSION_TTL_SECONDS`, los 5 de rate-limit/budget (§3), `DIALOGFLOW_AGENT_ID`, `DIALOGFLOW_LOCATION`,
`DIALOGFLOW_LANGUAGE_CODE`, `FIRESTORE_EMULATOR_HOST` (local).

**kb-sync:** `APP_MODE`, `PORT` (8080), `INGESTION_GCS_PREFIX` (`content/`), `GCP_PROJECT_ID`,
`VERTEX_DATASTORE_ID`, `VERTEX_DATASTORE_LOCATION` (`global`), `STORAGE_EMULATOR_HOST` (local).

**ingestion:** `GOOGLE_CLOUD_PROJECT`, `KB_BUCKET`, `INGESTION_GCS_PREFIX`, `KB_SYNC_URL` (local),
`VERTEX_DATASTORE_ID`/`_LOCATION`, `AUTH_SECRET` 🔑, `AUTH_URL`, `AUTH_TRUST_HOST`, `NEXT_PUBLIC_APP_URL`,
`ADMIN_EMAIL`/`ADMIN_PASSWORD` 🔑 (seed), `STORAGE_EMULATOR_HOST`/`FIRESTORE_EMULATOR_HOST` (local).

> En local/híbrido se monta `gcp-key.json` (`GOOGLE_APPLICATION_CREDENTIALS`) para usar Dialogflow/GCS
> reales. **En prod NO hay llaves:** cada Cloud Run usa su service account vía Workload Identity
> Federation (sin llaves long-lived — ver iam.tf / cicd.tf).

---

## 8. Build, despliegue y CI/CD (cambiar sin romper)

**Imágenes (Dockerfiles):**
- `chat-bff`, `kb-sync`: `node:20-slim`, ESM, corren como **no-root**, `EXPOSE 8080`.
- `ingestion`: Next.js **standalone**, usa **npm** (no pnpm — el tracing de standalone rompe con los
  symlinks de pnpm), `ENV HOSTNAME=0.0.0.0` (para Cloud Run). `Dockerfile.dev` para hot-reload local.
- Construir siempre **`--platform=linux/amd64`** (Cloud Run es amd64; el Mac es arm64).

**Local:** `docker-compose.yml` (emuladores fake-gcs + Firestore; o modo híbrido contra GCP real).
`docker compose up`. Tests: Vitest (`services/*/test/*.test.ts`), e2e Playwright.

**Prod:** Cloud Run + Terraform (`infra/terraform/`). **CI/CD:** GitHub Actions con **Workload Identity
Federation** (sin llaves; `cicd.tf`). Actualizar = subir imagen nueva + `gcloud run deploy` (nueva
revisión; rollback = revisión anterior). Ver MANUAL_IMPLEMENTACION §8.

**Para cambiar contenedores sin romper nada (workflow seguro):**
1. Cambias el código del servicio.
2. `pnpm lint && pnpm typecheck && pnpm test` en verde (los tests del **núcleo crítico** deben seguir
   pasando — ver tabla en CLAUDE.md).
3. Build amd64 + push + `gcloud run deploy` → crea una **revisión** (Cloud Run hace canary/rollback).
4. Si algo falla, Cloud Run revierte a la revisión anterior en un comando.

> Regla: los servicios **escalan a cero** (sin `min_instance`) → cambiar/redeployar no genera costo en
> reposo. El estado vive en Firestore/GCS, no en el contenedor → un redeploy no pierde datos.

---

## 9. Puntos de extensión (mejoras planeadas)

Pensado para iterar sin romper lo existente.

**"Subir más documentos" / carga masiva** (mejora prevista):
- Hoy el editor publica **un documento a la vez** (`publishDocument` → `saveContent` escribe 1
  `.html`+`.meta.json`).
- Para carga masiva: extender **`apps/ingestion`** (una ruta/UI de bulk-upload que recorra varios y
  llame `saveContent` por cada uno, o suba un ZIP/CSV y los expanda). El layout en el bucket
  (`content/<categoria>/<slug>`) y el `published_at` deben mantenerse.
- **`kb-sync` NO necesita cambios:** ya procesa cada archivo de forma independiente vía Eventarc
  (un evento por objeto). Vertex hace upsert INCREMENTAL por doc → escala por archivo.
- Cuidar: el `docId = sha1(content/<cat>/<slug>.html)` debe seguir igual en ingestion **y** kb-sync
  (si cambias el esquema de rutas, cambia en ambos o el check de "indexado" deja de cuadrar).

**Otros lugares naturales de extensión:**
- Nuevos campos de metadata → `DocumentMeta` (`gcs.ts`) + el form del editor + `structData` (se indexa
  como filtrable automáticamente).
- Nuevas categorías → `CATEGORIES`/`TEMPLATES` (`templates.ts`).
- Nuevos límites/anti-abuso → las env vars de §3 (sin tocar código).

---

## 10. Huecos conocidos / TODOs

Detectados en la auditoría de docs/código (priorizar según fase):
- **Observabilidad:** sin auditoría de turnos a BigQuery (TODO T-501), sin dashboards/SLOs definidos.
- **kb-sync:** sin dead-letter ni monitoreo del LRO de import (Fase 4).
- **Firestore:** sin reglas de seguridad declaradas (hoy el acceso es solo por service account).
- **Dialogflow CX:** el playbook/prompt del agente se configura en consola, **no versionado** en el repo.
- **Edición de documentos:** editar = re-publicar por slug; el versionado del bucket no se expone en la UI.
- **Tests:** el núcleo ya tiene cobertura unitaria completa — `session`+`promptGuard` (security.test.ts),
  `budget` (budget.test.ts), `ratelimit` (ratelimit.test.ts) e `import` (import.test.ts). Pendiente:
  tests de **integración** del flujo SSE end-to-end y **e2e** del widget (Playwright).
- **Auditoría de dependencias (`pnpm audit`):** **0 critical / 0 high / 0 low.** Versiones endurecidas:
  `vitest` 4, `hono` ≥4.12.26, `next-auth` beta.31, + `pnpm.overrides` (form-data, esbuild, postcss, protobufjs).
  **1 moderate aceptado:** `uuid` <11.1.1 (transitivo vía SDK de Google) — **no explotable** (el bug es en
  v3/v5/v6 pasando un buffer; los SDK usan v4) y forzar `uuid` 11.x (ESM-only) rompería `gaxios` en runtime.
  Re-evaluar cuando Google publique un `gaxios` con `uuid` parcheado.
