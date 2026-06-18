# Fase 3 — Conexión al agente real + demo del widget

> Cómo el `chat-bff` se conecta al agente de Conversational Agents y cómo probar
> el widget en el navegador. Verificado funcionando: 2026-06-04.

---

## Qué se logró

```
Navegador (widget Shadow DOM) → chat-bff (sesión + límites + budget)
   → Conversational Agents (Dialogflow CX) → Data Store (Vertex AI Search) → bucket
```

El chatbot responde con el **contenido real** publicado desde la app de ingesta.

---

## Datos del agente (proyecto my-gcp-project-dev)

| Recurso | Valor |
|---|---|
| App de chat (Engine) | `my-chat-agent_1780520989854` (tipo SOLUTION_TYPE_CHAT) |
| Agente Dialogflow CX | `00000000-0000-0000-0000-000000000001` |
| Location | `global` |
| Data Store conectado | `my-kb-datastore_0000000000000` |
| Service Account | `kb-ingesta@my-gcp-project-dev.iam.gserviceaccount.com` (rol `roles/dialogflow.client`) |

---

## Cómo se encontró el Agent ID (comandos de referencia)

Una App de Chat de Agent Builder crea un agente Dialogflow CX por detrás. El ID
del agente se obtiene del detalle del Engine. **Importante:** la API
`discoveryengine` requiere el header `x-goog-user-project` al usar credenciales de
usuario (si no, da `PERMISSION_DENIED / SERVICE_DISABLED`).

```bash
TOKEN=$(gcloud auth print-access-token)
QP="my-gcp-project-dev"

# 1. Listar las Apps (engines) de Agent Builder
curl -s -H "Authorization: Bearer $TOKEN" -H "x-goog-user-project: $QP" \
  "https://discoveryengine.googleapis.com/v1/projects/$QP/locations/global/collections/default_collection/engines"

# 2. Detalle del engine → campo chatEngineMetadata.dialogflowAgent = el agente
curl -s -H "Authorization: Bearer $TOKEN" -H "x-goog-user-project: $QP" \
  "https://discoveryengine.googleapis.com/v1/projects/$QP/locations/global/collections/default_collection/engines/ENGINE_ID"
```

---

## Pasos para conectar (reproducibles)

### 1. Permiso para llamar a Dialogflow
```bash
gcloud projects add-iam-policy-binding my-gcp-project-dev \
  --member="serviceAccount:kb-ingesta@my-gcp-project-dev.iam.gserviceaccount.com" \
  --role="roles/dialogflow.client" --condition=None
```

### 2. Configurar chat-bff en modo real (docker-compose.yml)
```yaml
chat-bff:
  environment:
    APP_MODE: gcp
    FIRESTORE_EMULATOR_HOST: firestore:8080   # contadores gratis (emulador)
    GCP_PROJECT_ID: my-gcp-project-dev
    DIALOGFLOW_AGENT_ID: 00000000-0000-0000-0000-000000000001
    DIALOGFLOW_LOCATION: global
    DIALOGFLOW_LANGUAGE_CODE: es
    GOOGLE_APPLICATION_CREDENTIALS: /gcp/key.json
  volumes:
    - ./gcp-key.json:/gcp/key.json:ro
```
> Truco demo: solo Dialogflow es real (factura). Los contadores siguen en el emulador (gratis).

### 3. Rebuild + arrancar
```bash
docker compose build chat-bff
docker compose up -d chat-bff
curl http://localhost:8080/healthz   # → {"ok":true,"mode":"gcp"}
```

---

## Cómo probar el WIDGET en el navegador

El widget es un `.js` estático servido en `:5500` (origen permitido en CORS) que
simula la web del cliente.

```bash
docker compose up -d widget-demo chat-bff
# Abrir en el navegador:
#   http://localhost:5500/demo.html
```

Aparece una **burbuja 💬** abajo a la derecha → clic → chat → preguntar sobre planes.

### Lo que hubo que ajustar para el widget
- **CORS en el BFF** (`hono/cors`): el navegador bloquea el fetch entre puertos sin él.
- **Espaciado del streaming**: el widget usaba `trim()` que pegaba las palabras; se cambió
  por `replace(/^data:\s?/, "")` para preservar espacios.
- **UI de burbuja**: launcher flotante + panel con header y mensajes estilo burbuja.

---

## Pruebas de funcionamiento (todas ✅)

| Prueba | Resultado |
|---|---|
| Origin no permitido → 403 | ✅ |
| Token inválido → 401 | ✅ |
| Body inválido → 400 | ✅ |
| Prompt injection → 422 | ✅ |
| Rate-limit (10/min) → 429 al 11° | ✅ |
| Respuesta real del bucket | ✅ (precios/planes correctos) |
| Multi-turno (memoria de contexto) | ✅ |
| Widget en navegador (CORS, burbuja, streaming) | ✅ |

---

## Pendiente: afinar el agente en la consola (no es código)

En preguntas de **inferencia** ("¿cuál es el más barato?"), el agente expone su
razonamiento interno (texto sobre `ask_rephrase`, `Parameter values`). Es la
configuración del **playbook** en la consola de Conversational Agents, sin afinar.

**Cómo arreglarlo** (consola → my-chat-agent → Playbook):
1. Quitar los ejemplos de plantilla del playbook.
2. Instrucción: "Responde de forma concisa usando solo el Data Store. Nunca
   expongas tu razonamiento interno."
3. O usar un Data Store agent puro sin playbook complejo.

---

## Facturación

Cada pregunta real (en curl o en el navegador) genera facturación de Dialogflow.
Para ver el costo real por interacción:
```
Consola GCP → Facturación → Informes → filtrar "Dialogflow" / "Conversational Agents"
```
Espera 1-2 días tras hacer ~20-50 preguntas. Ese es el número definitivo (mejor que
el estimado de docs/COSTOS.md). Hay $600 de crédito gratis para medir sin pagar.
