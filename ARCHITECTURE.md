# Arquitectura — Chatbot RAG Telco (GCP, Conversational Agents)

> Documento vivo. Cada fase del [ROADMAP](ROADMAP.md) lo actualiza.
> Estado: **Fase 0 — fundamentos y scaffold**.

## 1. Contexto del producto

Chatbot que responde preguntas sobre **productos y procedimientos** de una
empresa grande de telecomunicaciones en Ecuador (internet, TV, telefonía, nube
pública GCP, nube privada). Se embebe mediante un **widget propio** en el sitio
web del cliente, sin pedirle modificar su página más allá de pegar un snippet.

El conocimiento del bot se mantiene desde una **app interna de ingesta** (editor
TipTap) que el personal del cliente usa para crear/editar contenido. Ese
contenido viaja a un **bucket GCS**, y un **Data Store de Vertex AI Search** se
sincroniza **casi en tiempo real**. El motor de respuesta es **Conversational
Agents (Dialogflow CX)** con grounding sobre ese Data Store.

### Requisitos no funcionales que mandan en el diseño

| Requisito | Cómo se cumple |
|---|---|
| Servir el chat **solo en Ecuador** | Política geo de **Cloud Armor** (código país `EC`) en el Load Balancer global. |
| App de ingesta **solo a IPs públicas de la empresa** (sin VPN) | Allow-list de IPs en **Cloud Armor** + (opcional) **IAP** para auth por usuario. |
| **No nos pueden vaciar el presupuesto** (anti-runaway) | Kill-switch de costos: topes por sesión / IP / global diario en el BFF + **budget alerts** de GCP. |
| El widget **no debe poder hackearnos ni afectar la página del cliente** | Aislamiento por **Shadow DOM**, sin secretos en cliente, sesión firmada y de corta vida emitida por el BFF, CORS por origen, CSP. |
| El cliente **no toca su web** | Snippet de una línea que carga el widget desde nuestro CDN. |
| Control y métricas (qué preguntan, sesiones, costo, abuso) | Logs a **BigQuery** → dashboards en **Looker / Looker Studio**. |

## 2. Principio rector: el navegador nunca habla con GCP directamente

El widget **jamás** llama a Dialogflow ni a Vertex directamente. Todo pasa por
el **Chat BFF** (Backend-for-Frontend) en Cloud Run, que es el único punto donde
se aplican autenticación, sesiones, rate limiting, presupuesto, filtrado de
prompt-injection y auditoría. Esto evita fuga de credenciales y abuso directo de
las APIs gestionadas (que se cobran por uso).

## 3. Diagrama lógico

```mermaid
flowchart TB
    subgraph PUB["Internet (solo Ecuador via Cloud Armor geo)"]
        BROWSER["Navegador usuario final\nWidget JS (Shadow DOM)"]
    end

    subgraph EMP["Red de la empresa (IPs públicas allow-list)"]
        EDITOR["Personal del cliente\nApp Ingesta (Next.js + TipTap)"]
    end

    subgraph LB["Global HTTPS LB + Cloud Armor"]
        ARMOR_PUB["Policy A: geo=EC, WAF, rate-bans (widget/BFF)"]
        ARMOR_ING["Policy B: IP allow-list empresa (+IAP) (ingesta)"]
    end

    subgraph RUN["Cloud Run (serverless, escala a 0)"]
        BFF["chat-bff\nsesiones · rate-limit · budget · prompt-guard"]
        INGEST["ingestion (Next.js)"]
        SYNC["kb-sync\nimport a Vertex AI Search"]
    end

    subgraph DATA["Servicios gestionados GCP"]
        CX["Conversational Agents\n(Dialogflow CX) + Data Store handler"]
        VAIS["Vertex AI Search\nData Store (unstructured)"]
        GCS[("GCS bucket\nknowledge base")]
        REDIS[("Firestore\nusers · audit · rate/budget")]
        BQ[("BigQuery\nlogs + métricas")]
        SM[("Secret Manager")]
    end

    LOOKER["Looker / Looker Studio\ndashboards + seguridad"]

    BROWSER -- snippet+SSE --> ARMOR_PUB --> BFF
    EDITOR --> ARMOR_ING --> INGEST
    BFF --> CX --> VAIS --> GCS
    BFF --> REDIS
    BFF --> BQ
    BFF --> SM
    INGEST -- exporta contenido --> GCS
    GCS -- Eventarc (object finalized) --> SYNC --> VAIS
    BQ --> LOOKER
```

## 4. Componentes

### 4.1 Plano de conocimiento (ingesta → grounding)

- **App de ingesta** (`apps/ingestion`, Next.js + TipTap). El cliente redacta
  contenido estructurado. Al guardar, exporta a GCS (HTML/Markdown + metadata
  JSON) bajo el prefijo `content/`. Cada documento lleva metadata (categoría,
  producto, vigencia) para filtrado y citaciones.
  - **Identidad y control:** login con **Auth.js (Credentials)**, roles
    **EDITOR/ADMIN**, y **auditoría** (login + publicaciones + gestión de usuarios)
    en **Firestore** (gestionado, replicado por Google; emulador en local). Dos
    vistas: `/documents` (editor + lista del bucket) y `/admin` (usuarios +
    auditoría, solo ADMIN). Ver [ADR-0007](docs/adr/0007-ingestion-auth-prisma.md)
    (auth) y [ADR-0008](docs/adr/0008-firestore-en-vez-de-cloudsql.md) (Firestore).
- **GCS bucket** (`KB_BUCKET`): fuente de verdad del conocimiento. Versionado
  activado para poder revertir contenido.
- **kb-sync** (`services/kb-sync`, Cloud Run). Disparado por **Eventarc** ante
  `object.finalized`/`object.deleted` en el bucket. Llama a la API de Vertex AI
  Search (`documents.import` / `purge`) para actualizar el Data Store. Esto da la
  **frescura casi en tiempo real** (segundos a minutos, no es streaming real:
  ver [ADR-0003](docs/adr/0003-near-realtime-sync-eventarc.md)).
- **Vertex AI Search Data Store**: indexa el contenido, hace búsqueda
  semántica + lexical y entrega pasajes con citación.

### 4.2 Plano de conversación (widget → respuesta)

- **Widget** (`apps/widget`, JS vanilla + Shadow DOM). Snippet de una línea en
  la web del cliente. Cero dependencias de framework, cero secretos, aislado del
  DOM y CSS de la página anfitriona.
- **chat-bff** (`services/chat-bff`, Hono + TypeScript, Cloud Run). Orquesta:
  1. Emite/valida **token de sesión** firmado (HMAC, corta vida, ligado a origen).
  2. **Rate limiting** por sesión e IP (Firestore — ADR-0009).
  3. **Presupuesto / kill-switch**: topes de turnos por sesión y global diario.
  4. **Prompt-guard**: heurísticas anti prompt-injection / jailbreak.
  5. Llama a **Dialogflow CX** (`streamingDetectIntent`) y hace stream (SSE) al widget.
  6. **Audita** cada turno a BigQuery (sin PII sensible).
- **Conversational Agents (Dialogflow CX)**: agente con Data Store handler;
  genera respuestas grounded con citaciones. Ver
  [ADR-0002](docs/adr/0002-conversational-agents-data-store.md).

> **¿Por qué un widget propio + BFF y no embeber Dialogflow directo?**
> Embeber el "Dialogflow Messenger" de Google en la web del cliente (o llamar a la
> API desde el navegador) es la opción simple, pero **se descarta**: no permite
> imponer nuestros límites de sesión/IP/costo, expone credenciales o depende del
> control de Google, y no permite el geo-fencing ni cortar IPs. El patrón
> **widget estático + BFF propio** (ADR-0004) pone TODO el control del lado servidor.
> El widget es un `.js` estático (servido por CDN, no "corre" en una máquina); lo que
> corre en Cloud Run y concentra el control es el **chat-bff**.

### 4.2.1 Exposición pública y control de abuso (valores reales del proyecto)

El BFF es el único punto expuesto al mundo. Cada turno pasa por estas defensas en
orden, y **solo el último paso incurre en costo** (llamada a Dialogflow):

```
Cloud Armor (borde) → sesión → rate-limit → presupuesto → prompt-guard → Dialogflow
```

| Control | Umbral | Dónde | Qué hace al superarse |
|---|---|---|---|
| Tope global diario | **3000 turnos/día** | `budget.ts` | La 3001 recibe mensaje amable; **no llama a Dialogflow** |
| Tope por sesión | **10 preguntas/sesión** | `budget.ts` | Corta esa sesión |
| Ráfaga por sesión | **10/min** | `ratelimit.ts` | HTTP 429 |
| Ráfaga por IP | **20/min** | `ratelimit.ts` | HTTP 429 |
| DDoS / scraping por IP | rate-based ban | Cloud Armor | Banea la IP en el borde (antes del BFF) |
| Geo | solo `EC` | Cloud Armor | 403 fuera de Ecuador |
| Inyección/jailbreak | heurísticas | `promptGuard.ts` | 422 sin gastar turno |

Estos números viven en variables de entorno (`.env` / Secret Manager) y se ajustan
sin recompilar. El **tope global diario es la red de seguridad final**: aunque todo
lo demás falle, el costo del día está acotado.

### 4.3 Plano de seguridad y borde

- **Global HTTPS Load Balancer + Cloud Armor** con dos políticas (ver
  [ADR-0005](docs/adr/0005-cloud-armor-geo-ip.md)):
  - **A (widget/BFF):** `origin.region_code == 'EC'`, reglas WAF OWASP,
    rate-based bans, bot management.
  - **B (ingesta):** allow-list de IPs públicas de la empresa, deny por defecto;
    opcional **IAP** para identidad por usuario encima del filtro de IP.
- **IAM**: una service account por servicio, mínimo privilegio. Sin llaves
  long-lived: CI usa **Workload Identity Federation**.
- **Secret Manager**: todas las llaves/firmas.

### 4.4 Observabilidad y control

- **Cloud Logging/Monitoring**: métricas técnicas, SLOs, alertas.
- **BigQuery** (`chat_analytics`): un registro por turno (timestamp, sesión
  hasheada, intent, latencia, tokens/costo estimado, flags de abuso, citas).
- **Looker / Looker Studio**: dashboards de negocio (preguntas frecuentes,
  deflexión, satisfacción) y de seguridad (sesiones sospechosas, picos de costo).
- **GCP Budgets**: alertas por umbral + acción programática de kill-switch.

## 5. Regiones y latencia

- **Vertex AI Search / Conversational Agents**: `global` o multi-región `us`/`eu`
  (no hay región Sudamérica para estos servicios al momento de escribir; validar).
- **Cloud Run**: desplegar el BFF en `us-east1` para co-ubicarlo con el backend de
  IA (Vertex/Agents en `us`/`global`), que domina la latencia del RAG+LLM. Alternativa
  más cercana a Ecuador: `southamerica-east1` (São Paulo) o `southamerica-west1` (Santiago).
- **Servir "solo en Ecuador"** es control de *acceso* (Cloud Armor geo), no de
  región física. El widget estático se sirve por **Cloud CDN** para baja latencia.

## 6. Entornos

| Entorno | Dónde | Datos / motor |
|---|---|---|
| **local** (Mac mini, Docker) | `docker-compose.yml` | GCS→fake-gcs, **Firestore→emulador** (users/auditoría + rate-limit/budget), Dialogflow/Vertex→mock. Sin Redis. |
| **dev** (GCP) | proyecto `telco-rag-dev` | Servicios GCP reales; tests de contrato nightly. |
| **staging** (GCP) | proyecto `telco-rag-stg` | Igual a prod, datos de prueba. |
| **prod** (GCP) | proyecto `telco-rag-prod` | Tráfico real. |

Separación de proyectos por entorno = aislamiento de IAM, presupuesto y blast radius.

## 7. Decisiones registradas (ADRs)

| ID | Título | Status |
|---|---|---|
| [0001](docs/adr/0001-managed-rag-on-gcp.md) | RAG gestionado en GCP (vs self-hosted) | Accepted |
| [0002](docs/adr/0002-conversational-agents-data-store.md) | Conversational Agents + Data Store | Accepted |
| [0003](docs/adr/0003-near-realtime-sync-eventarc.md) | Sync casi-real-time vía Eventarc | Accepted |
| [0004](docs/adr/0004-widget-bff-pattern.md) | Patrón Widget + BFF | Accepted |
| [0005](docs/adr/0005-cloud-armor-geo-ip.md) | Cloud Armor: geo EC + IP allow-list | Accepted |
| [0006](docs/adr/0006-monorepo-typescript.md) | Monorepo TypeScript (pnpm) | Accepted |
| [0007](docs/adr/0007-ingestion-auth-prisma.md) | Auth (Auth.js) en ingesta (persistencia superseded por 0008) | Accepted |
| [0008](docs/adr/0008-firestore-en-vez-de-cloudsql.md) | Firestore en vez de Cloud SQL (costo/volumen) | Accepted |
| [0009](docs/adr/0009-firestore-counters-sin-memorystore.md) | Firestore para contadores (sin Memorystore) | Accepted |

## 8. Pendientes por fase

Ver [ROADMAP.md](ROADMAP.md). Resumen: F1 BFF+widget mock → F2 ingesta+sync →
F3 Conversational Agents real → F4 seguridad/Armor → F5 observabilidad/Looker →
F6 hardening + carga + go-live.
