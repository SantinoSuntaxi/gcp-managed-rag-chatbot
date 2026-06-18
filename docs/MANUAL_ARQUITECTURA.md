# Manual de Arquitectura — Chatbot RAG Telco

> Explicación completa con diagramas y conceptos. **Dos niveles:** primero para el
> cliente (sin tecnicismos), luego técnico. Si lees esto en 6 meses, entiendes todo.

---

# PARTE 1 — Para el cliente (simple)

## ¿Qué hace este sistema?

Un **asistente virtual** en la web de la telco que responde preguntas de los clientes
(planes, precios, promociones, soporte) usando **el contenido real de la empresa** —
no inventa, responde con lo que el personal de la telco escribe.

## Las 3 piezas que ve la gente

```
┌────────────────────┐     ┌────────────────────┐     ┌────────────────────┐
│  1. PANEL INTERNO  │     │  2. EL CEREBRO     │     │  3. EL CHAT        │
│                    │     │     (en la nube)   │     │                    │
│  El personal de la │     │  Lee el contenido  │     │  La burbujita en   │
│  telco escribe los │ ──▶ │  y genera las      │ ──▶ │  la web. El cliente│
│  planes, promos,   │     │  respuestas        │     │  pregunta y recibe │
│  manuales (TipTap) │     │                    │     │  respuesta al       │
│                    │     │                    │     │  instante           │
└────────────────────┘     └────────────────────┘     └────────────────────┘
  Solo empleados            Google Cloud               Todos en Ecuador
  (IPs de la empresa)       (gestionado)               (controlado y seguro)
```

## ¿Por qué es seguro y no se sale de control?

| Preocupación | Cómo se resuelve |
|---|---|
| "Que un bot agote el presupuesto" | Tope de 3.000 preguntas/día — la 3.001 no gasta más |
| "Que ataquen el chat" | Solo funciona en Ecuador; se bloquean IPs abusivas |
| "Que dañen la web del cliente" | El chat está aislado; no toca la página |
| "Que roben datos" | El navegador nunca habla con Google directamente |

## ¿Cuánto cuesta operar?

~**$450–650/mes** para 50.000 preguntas/mes. Cada pregunta cuesta ~1 centavo. Como
cada llamada a soporte humano cuesta $2–5, el ahorro es enorme. Detalle en
[COSTOS.md](COSTOS.md).

---

# PARTE 2 — Técnico

## Conceptos clave (glosario)

| Concepto | Qué es (en simple) |
|---|---|
| **RAG** | "Retrieval-Augmented Generation". El bot **busca** en tus documentos y **genera** la respuesta con eso. No inventa. |
| **Vertex AI Search** | El motor de Google que indexa tus documentos y busca por significado. |
| **Conversational Agents (Dialogflow CX)** | El "cerebro" conversacional: maneja la charla y genera respuestas grounded. |
| **Data Store** | La "biblioteca" indexada donde vive tu conocimiento, lista para buscar. |
| **BFF** | "Backend-for-Frontend". Tu servidor intermedio que controla todo antes de llamar a Google. |
| **Cloud Run** | Donde corren tus contenedores. Escala solo, paga por uso. |
| **Cloud Armor** | El "portero" en el borde: geo-bloqueo, anti-DDoS. |
| **Firestore** | Base de datos rápida para usuarios, auditoría y contadores. |
| **Eventarc** | Conecta "pasó algo en el bucket" → "ejecuta este servicio". |
| **Terraform** | Describe la infraestructura como código; la crea/recrea idéntica. |

## Diagrama de arquitectura completo

```mermaid
flowchart TB
    subgraph EMP["🏢 Red de la empresa (IPs públicas)"]
        EDITOR["Personal telco<br/>edita contenido"]
    end
    subgraph PUB["🌎 Internet (solo Ecuador)"]
        USER["Cliente final<br/>navegador + widget"]
    end

    subgraph BORDE["Cloud Armor + Load Balancer"]
        AR_ING["Policy: IPs empresa + IAP"]
        AR_CHAT["Policy: geo EC + anti-DDoS"]
    end

    subgraph RUN["☁️ Cloud Run (contenedores, escalan a cero)"]
        INGESTION["ingestion<br/>Next.js + TipTap"]
        BFF["chat-bff<br/>sesión·rate·budget·prompt-guard"]
        KBSYNC["kb-sync<br/>sincroniza a Vertex"]
    end

    subgraph MGD["Servicios gestionados de Google"]
        GCS[("GCS<br/>contenido")]
        FS[("Firestore<br/>users·audit·contadores")]
        VAIS[("Vertex AI Search<br/>Data Store")]
        CX["Conversational Agents<br/>Dialogflow CX"]
        BQ[("BigQuery<br/>analítica")]
        SM[("Secret Manager")]
    end

    LOOKER["📊 Looker"]

    EDITOR --> AR_ING --> INGESTION
    USER --> AR_CHAT --> BFF
    INGESTION -- publica --> GCS
    INGESTION --> FS
    GCS -- Eventarc --> KBSYNC --> VAIS
    BFF --> CX --> VAIS --> GCS
    BFF --> FS
    BFF --> CX
    BFF -- logs --> BQ --> LOOKER
    INGESTION & BFF --> SM
```

## Los dos flujos principales

### Flujo A — El contenido entra (ingesta)

```
Editor escribe en TipTap → publica
   ↓
ingestion guarda en GCS:  content/planes/fibra.html + .meta.json
   ↓ (Eventarc detecta el cambio)
kb-sync lee el .meta.json → construye un JSONL (id + metadata + uri)
   ↓
Vertex AI Search importa el documento (chunking + embeddings + índice)
   ↓
El conocimiento queda disponible para el bot (en 1-3 min)
```

### Flujo B — El cliente pregunta (conversación)

```
Cliente escribe en el widget (burbuja)
   ↓
chat-bff aplica las defensas EN ORDEN (solo el último paso cuesta dinero):
   1. ¿origen permitido?  2. ¿sesión válida?  3. ¿rate-limit?
   4. ¿prompt-injection?  5. ¿presupuesto?    6. → llama al agente
   ↓
Conversational Agents busca en el Data Store → genera respuesta grounded
   ↓
chat-bff hace stream (SSE) de la respuesta al widget → el cliente la ve
```

## Por qué cada decisión (resumen de ADRs)

| Decisión | Por qué | ADR |
|---|---|---|
| RAG gestionado (no propio) | 1 persona no puede operar un motor propio | [0001](adr/0001-managed-rag-on-gcp.md) |
| Conversational Agents + Data Store | Respuestas grounded con citaciones sin orquestar | [0002](adr/0002-conversational-agents-data-store.md) |
| Sync casi-real-time (Eventarc) | Frescura en minutos con control total | [0003](adr/0003-near-realtime-sync-eventarc.md) |
| Widget propio + BFF | Control de sesiones/IPs/costo del lado servidor | [0004](adr/0004-widget-bff-pattern.md) |
| Cloud Armor (geo + IP) | Servir solo Ecuador; ingesta solo empresa | [0005](adr/0005-cloud-armor-geo-ip.md) |
| Monorepo TypeScript | Un solo lenguaje para una persona | [0006](adr/0006-monorepo-typescript.md) |
| Auth.js en la ingesta | Login con roles estándar | [0007](adr/0007-ingestion-auth-prisma.md) |
| Firestore (no Cloud SQL) | Costo/volumen: ~$0 vs $15-25/mes | [0008](adr/0008-firestore-en-vez-de-cloudsql.md) |
| Firestore para contadores (no Redis) | Ahorra $35-100/mes de Memorystore | [0009](adr/0009-firestore-counters-sin-memorystore.md) |

## Las 6 capas de seguridad (defensa en profundidad)

```
1. Cloud Armor (borde)    → geo EC, anti-DDoS, IPs empresa  ← antes de tu código
2. Sesión firmada (HMAC)  → token de corta vida, ligado a origen
3. Rate-limit             → por sesión, por IP, por creación de sesión
4. Prompt-guard           → filtra inyección/jailbreak
5. Presupuesto            → kill-switch: 10/sesión, 3000/día
6. Grounding del agente   → responde solo desde el Data Store
```

Cada capa asume que la anterior puede fallar. Solo el paso final (agente) cuesta dinero.

## Entornos

| Entorno | Dónde | Datos |
|---|---|---|
| **local** (Mac) | Docker | Todo emulado (gratis): fake-gcs, emulador Firestore, mock Dialogflow |
| **prod** (GCP) | Cloud Run + gestionados | Servicios reales, desplegados con Terraform |

> Filosofía: **se construye y prueba todo en local primero**, y al pasar a GCP solo
> cambian endpoints y credenciales. Por eso los baches se encuentran gratis.

## Mapa del repositorio

```
apps/ingestion   → panel TipTap (Next.js)        services/chat-bff → BFF (Hono)
apps/widget      → widget Shadow DOM             services/kb-sync  → sync a Vertex
infra/terraform  → toda la infra como código     docs/             → ADRs + manuales
```

---

## Para profundizar

- Cómo funciona el pipeline en detalle: [PIPELINE_COMO_FUNCIONA.md](PIPELINE_COMO_FUNCIONA.md)
- Costos: [COSTOS.md](COSTOS.md)
- Despliegue paso a paso: [MANUAL_IMPLEMENTACION.md](MANUAL_IMPLEMENTACION.md)
- Seguridad de despliegue: [FASE4_SEGURIDAD_DESPLIEGUE.md](FASE4_SEGURIDAD_DESPLIEGUE.md)
- Decisiones: [adr/](adr/)
