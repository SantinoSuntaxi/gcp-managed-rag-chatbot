# Lecciones aprendidas

> Bitácora para aprender a hacer esto profesionalmente con IA y GCP. Anota aquí
> lo que **costó, sorprendió o se hizo bien**, no lo obvio. Una entrada por
> aprendizaje. Esto es lo que conviertes en experiencia vendible.

Formato de cada entrada:

```
## YYYY-MM-DD — Título corto
**Contexto:** qué estabas haciendo.
**Qué pasó / qué aprendí:** el insight.
**Cómo lo aplico a futuro:** la regla que te llevas.
**Fase/Tarea:** T-NNN.
```

---

## 2026-06-03 — Arrancar por arquitectura y decisiones, no por código
**Contexto:** Inicio del proyecto con Claude Code.
**Qué aprendí:** Definir ARCHITECTURE.md + ADRs + ROADMAP **antes** de escribir
código hace que cada sesión posterior sea más barata y consistente: Claude ya
tiene el contexto en `CLAUDE.md` y no hay que re-explicar nada. Las decisiones
quedan justificadas y reversibles.
**Cómo lo aplico:** En todo proyecto serio con IA, la Fase 0 es documentación y
decisiones. El código viene después, guiado por esos documentos.
**Fase/Tarea:** T-001, T-002.

## 2026-06-03 — RAG gestionado vs self-hosted depende de quién mantiene
**Contexto:** Ya existía un motor RAG propio (`chatbot-widget`), pero aquí se
eligió GCP gestionado.
**Qué aprendí:** Para una entrega **individual** a una empresa grande, minimizar
operación pesa más que el control fino. El mismo equipo no puede operar un motor
self-hosted Y entregar a tiempo. La elección "managed vs DIY" es de **operación**,
no solo técnica.
**Cómo lo aplico:** Decidir build-vs-buy según quién va a operar y mantener, no
según qué es "más cool" técnicamente.
**Fase/Tarea:** ADR-0001.

## 2026-06-03 — pnpm en Docker genera symlinks rotos cuando el proyecto está en /app
**Contexto:** App Next.js en Docker con bind mount del código + volumen named para `node_modules`.
**Qué pasó:** pnpm genera symlinks relativos (`../../../node_modules/.pnpm/...`) que resuelven
fuera de `/app` cuando el proyecto está solo 2 niveles abajo de `/`. Next.js no se encontraba
aunque `pnpm install` terminaba sin errores.
**Cómo lo aplico:** Para Next.js en Docker con bind mount + named volume para `node_modules`,
usar **`npm install` en el Dockerfile** (no pnpm) y dejar que Docker inicialice el named
volume desde la imagen. El named volume toma precedencia sobre el bind mount para `node_modules`.
Nunca correr `pnpm install` en el `command` del compose — sobreescribe el volumen con symlinks rotos.
También: pinear `pnpm@9.x` en los Dockerfiles con `corepack prepare` — corepack activa la
versión más reciente (11.x) que puede ser incompatible con Node 20.
**Fase/Tarea:** T-201.

## 2026-06-03 — Volúmenes anónimos de Docker se destruyen al recrear el contenedor
**Contexto:** Cambios de puerto/config en docker-compose causaban "Recreate" del contenedor.
**Qué pasó:** Los volúmenes anónimos (`- /app/node_modules`) se destruyen con el contenedor.
El `pnpm install` corría de nuevo pero el volumen empezaba vacío cada vez.
**Cómo lo aplico:** Siempre usar **volúmenes con nombre** para `node_modules` y `.next` en
desarrollo con bind mounts. Solo los volúmenes con nombre sobreviven recreaciones.
**Fase/Tarea:** T-201.

## 2026-06-03 — fake-gcs + @google-cloud/storage v7: .download() arma mal la URL
**Contexto:** kb-sync lee el .meta.json de fake-gcs para construir el JSONL de Vertex.
**Qué pasó:** El SDK `@google-cloud/storage` v7 contra el emulador construye la URL de
descarga como `/b/{bucket}/o/{obj}?alt=media` (omite `/storage/v1`) → fake-gcs responde 404.
El bug es SOLO del emulador; contra GCS real `.download()` funciona.
**Cómo lo aplico:** En código que corre tanto local como en GCP y lee de GCS, detectar
`STORAGE_EMULATOR_HOST` y leer vía `fetch` al path REST `/storage/v1/b/.../o/...?alt=media`
en local; usar el SDK solo en GCP. Además fake-gcs necesita `-external-url` para que los
mediaLink no apunten a `0.0.0.0`.
**Fase/Tarea:** T-204.

## 2026-06-04 — Recrear el emulador de Firestore deja la app con conexión muerta
**Contexto:** Tras varios reinicios por choques de puerto, el contenedor de Firestore
se recreó pero el de ingesta (Next.js) siguió corriendo. El login empezó a fallar con
`CredentialsSignin` aunque la contraseña era correcta.
**Qué aprendí:** Dos problemas combinados: (1) el emulador `mtlynch/firestore-emulator`
guarda datos **en memoria** — al recrearlo se pierde todo (aunque el seed re-siembra al
arrancar la ingesta). (2) El proceso Next.js mantiene una **conexión gRPC a la IP del
contenedor viejo** de Firestore; al recrearse, esa IP muere y `authorize()` falla en
silencio (NextAuth lo reporta como `CredentialsSignin` genérico).
**Cómo lo aplico:** Si recreas el contenedor de Firestore, **reinicia también la ingesta**
(`docker compose restart ingestion`) para que reconecte y re-siembre. Para diagnosticar:
`docker compose exec ingestion npx tsx scripts/reset-admin.ts` verifica el hash y reescribe
el admin. Regla general: contenedores con conexión persistente (gRPC/DB) deben reiniciarse
si su dependencia se recrea.
**Fase/Tarea:** operación local.

## 2026-06-04 — La API discoveryengine exige header de quota project con credenciales de usuario
**Contexto:** Buscando el agente, las llamadas REST a `discoveryengine.googleapis.com`
con `gcloud auth print-access-token` daban `PERMISSION_DENIED / SERVICE_DISABLED`
("requires a quota project").
**Qué aprendí:** Con credenciales de USUARIO (no service account), las APIs de
discoveryengine/vertex exigen el header `x-goog-user-project: PROJECT_ID`. Sin él,
fallan aunque el usuario tenga permisos. (Con service account no hace falta.)
**Cómo lo aplico:** En cualquier `curl` a discoveryengine/vertex con token de usuario,
agregar `-H "x-goog-user-project: PROJECT_ID"`. El error inicial enmascaró que SÍ
existían los recursos (parecían "vacíos").
**Fase/Tarea:** T-301.

## 2026-06-04 — Una App de Chat de Agent Builder crea un agente Dialogflow CX por detrás
**Contexto:** El escaneo de agentes Dialogflow CX no encontraba nada, pero el chat
sí estaba configurado.
**Qué aprendí:** Cuando creas una "App de Chat" (Engine SOLUTION_TYPE_CHAT) en Agent
Builder/Conversational Agents, NO aparece como agente suelto — el agente Dialogflow CX
está referenciado en `engine.chatEngineMetadata.dialogflowAgent`. Para el BFF se usa
ese agente con `detectIntent`.
**Cómo lo aplico:** Para encontrar el agente de una App de Chat, pedir el detalle del
Engine y leer `chatEngineMetadata.dialogflowAgent`, no listar agentes directamente.
**Fase/Tarea:** T-301.

## 2026-06-18 — pnpm rompe el `standalone` de Next.js (distinto del bind-mount)
**Contexto:** Dockerfile de producción de la ingesta (build limpio, sin bind mount) para Cloud Run.
**Qué pasó:** Aun sin bind mount, `next build` en modo `output: "standalone"` rastrea las
dependencias siguiendo `node_modules` y **copia solo lo que encuentra** a `.next/standalone`.
Con pnpm (symlinks a `.pnpm/`), el rastreo se queda corto y el contenedor arranca pero muere
en runtime con `Cannot find module`. Es un fallo **distinto** al de los symlinks rotos del
bind-mount (2026-06-03): aquí el `install` y el `build` terminan OK; falla al ejecutar.
**Cómo lo aplico:** Para cualquier imagen Next.js `standalone`, usar **`npm install` en el
Dockerfile** (node_modules plano → standalone completo). Reservar pnpm para servicios sin
standalone (chat-bff, kb-sync). Además, si el proyecto no tiene `public/`, hacer `mkdir -p public`
antes del `COPY` del runtime, o el build falla con `"/app/public": not found`.
**Fase/Tarea:** Despliegue Fase 1 (imágenes reales a Cloud Run).

## 2026-06-18 — El contenedor de prod no siembra el admin; hay que hacerlo a mano
**Contexto:** En local, la ingesta corre `seed.ts` al arrancar y crea el admin. En Cloud Run no.
**Qué pasó:** La imagen de producción solo ejecuta `node server.js` (no el seed). Tras desplegar,
el panel no dejaba entrar porque la colección `users` de la Firestore real estaba vacía.
**Cómo lo aplico:** Tras desplegar la ingesta, crear el admin una vez apuntando a la Firestore
real: `GOOGLE_CLOUD_PROJECT=<proj> ADMIN_EMAIL=… ADMIN_PASSWORD=… npx tsx scripts/seed.ts`
(requiere `gcloud auth application-default login`). El script es idempotente.
**Fase/Tarea:** Despliegue Fase 1.

## 2026-06-18 — El build de producción caza bugs que `next dev` esconde; validar la imagen local
**Contexto:** Antes de subir las imágenes a Cloud Run, construimos la imagen de la ingesta en local.
**Qué pasó:** El `docker build` (que corre `next build` con type-check completo) falló con 3 bugs que
`next dev` nunca mostró: (1) `params` síncrono en un route handler (Next 15 los hace `Promise`),
(2) `v.label` sobre un `string`, (3) tipos de `@google-cloud/storage` (`.download()` no trae metadata).
Además, sin `.dockerignore` el `COPY . .` arrastraba el `node_modules` local (pnpm/arm64) sobre el de npm.
**Cómo lo aplico:** **Construir y arrancar la imagen de producción en local ANTES de desplegar**
(`docker build` + `docker run` + `curl`). `next dev` no type-checkea como `next build`. Tener
`.dockerignore` (node_modules, .next, .env) en toda app Next dockerizada.
**Fase/Tarea:** Despliegue Fase 1.

## 2026-06-18 — Next standalone + Cloud Run: fijar HOSTNAME=0.0.0.0 o no escucha
**Contexto:** El contenedor de la ingesta arrancaba pero no respondía en algunos modos de ejecución.
**Qué aprendí:** El `server.js` del standalone bindea a `process.env.HOSTNAME`. Plataformas Knative
(Cloud Run, GKE) pueden inyectar un `HOSTNAME` que no es una IP bindeable → el server no escucha y
Cloud Run falla con *"container failed to start and listen on PORT"*. El síntoma local: arranca pero
`curl` da 000 y no hay logs.
**Cómo lo aplico:** En el `Dockerfile` de cualquier Next standalone para Cloud Run, poner
`ENV HOSTNAME=0.0.0.0`. Verificar el arranque con un `docker run` + `curl` que devuelva 200/307.
**Fase/Tarea:** Despliegue Fase 1.

## 2026-06-18 — `terraform destroy` NO borra la BD de Firestore por defecto (la abandona)
**Contexto:** Migración de región (`southamerica-west1` → `us-east1`). Tras un `terraform destroy`,
el state quedó vacío pero la Firestore `(default)` seguía viva en GCP.
**Qué pasó:** `google_firestore_database`, por seguridad, **no borra la base real** en el destroy si
no tiene `deletion_policy = "DELETE"`: la quita del state pero la deja en GCP (las BDs suelen tener
datos críticos). El despliegue original no tenía esa línea → BD **huérfana** que bloquea el siguiente
`apply` (*"(default) already exists"*), y encima en la región equivocada (location inmutable).
**Cómo lo aplico:** Poner `deletion_policy = "DELETE"` en `google_firestore_database` desde el inicio
si la BD es recreable. Borrar una huérfana: `gcloud firestore databases delete --database="(default)"`
(es flag, no posicional). Y la regla grande: **un state vacío NO garantiza que GCP esté limpio** —
verificar siempre con `gcloud` (ground truth), no solo con `terraform state list`.
**Fase/Tarea:** Migración de región, Fase 1.

## 2026-06-19 — Esperar la operación de import en el handler de Eventarc → cascada de imports
**Contexto:** kb-sync importaba a Vertex con `await operation.promise()` dentro del handler HTTP que dispara Eventarc.
**Qué pasó:** la importación a Vertex es una operación **larga** (minutos). Al esperarla, el handler
tardaba minutos en responder; Eventarc (Pub/Sub push, entrega "al menos una vez") superaba su
deadline y **reenviaba** el evento → kb-sync lanzaba otra importación → **cascada** de docenas de
imports del MISMO doc (uno cada ~8 min, el backoff de Eventarc). Sin duplicados (mismo docId =
upsert), pero desperdicio de cuota e "Import in progress" colgados.
**Cómo lo aplico:** en un handler disparado por Eventarc/Pub/Sub, **NO esperar operaciones largas**:
lanzarlas (`importDocuments`) y devolver 200 rápido; Vertex las procesa async. El tiempo de respuesta
del handler debe ser **<< el deadline de la suscripción**. Monitoreo/dead-letter va aparte (Fase 4).
**Fase/Tarea:** Fix del pipeline (kb-sync v2).

## 2026-06-19 — Confirmar "indexado" comparando published_at, no solo "¿existe?"
**Contexto:** El editor de la ingesta confirmaba "indexado" con un `documents.get` (¿existe el doc?).
**Qué pasó:** al **re-publicar** (actualizar) un doc, `documents.get` devolvía 200 por la versión
**vieja** (mientras la nueva aún importaba), así que el editor decía "Indexado" prematuramente.
**Cómo lo aplico:** comparar el `structData.published_at` del Data Store con el de la publicación
recién hecha. Mientras el import está en curso, el doc conserva el `structData` anterior → el campo
solo cambia al terminar. Así el editor espera a que **esa** versión quede indexada. El docId que
consulta la ingesta = `sha1(ruta)`, idéntico al `documentIdFor` de kb-sync.
**Fase/Tarea:** Fix del pipeline (ingesta v3).

## 2026-06-20 — El RAG no generaba: faltaba SEARCH_ADD_ON_LLM (el chat engine no lo enciende)
**Contexto:** Vertex AI Search + Conversational Agents creados por Terraform. El agente caía
siempre en `sys.no-match-default` ("no entendí / reformula"); nunca generaba desde el data store.
**Qué pasó:** El `google_discovery_engine_chat_engine` (CHAT) **NO expone ni enciende** el add-on
de LLM. Las respuestas **generativas** de Vertex AI Search se encienden **A NIVEL DE COLECCIÓN**
con un `google_discovery_engine_search_engine` que tenga `search_add_ons = ["SEARCH_ADD_ON_LLM"]`.
Sin **ningún** engine con ese add-on en la colección, el data store handler del agente no puede
generar → no-match. Además, un search engine exige un data store con `SOLUTION_TYPE_SEARCH` (un
data store CHAT-only NO sirve y aparece como "not compatible with search apps").
**Diagnóstico rápido:** el `:answer` del motor falla con *"This feature is only available when
Large Language Model add-on is enabled"* (FAILED_PRECONDITION) si está apagado.
**Cómo lo aplico (config IaC correcto, verificado):** UN solo data store con AMBOS solution types
`["SOLUTION_TYPE_CHAT", "SOLUTION_TYPE_SEARCH"]`. CHAT lo **EXIGE** el chat_engine (doc del provider:
"All listed DataStores must be SOLUTION_TYPE_CHAT"); SEARCH permite colgarle un `search_engine` con
`SEARCH_ADD_ON_LLM` (**tier STANDARD basta — NO Enterprise**) que enciende lo generativo. El agente
auto-creado por el chat_engine HEREDA ese data store (sin pasos manuales) y, como ya trae el LLM,
genera. `depends_on` del chat_engine al search_engine para que el LLM exista antes del agente
(propaga ~5 min). NO usar SEARCH-only (rompe el chat_engine) ni CHAT-only (no genera). kb-sync y
chat-bff apuntan al MISMO data store. CHAT+SEARCH cuesta IGUAL que SEARCH-only (mismo data store);
el costo es la generación por query, topada por el budget kill-switch. **Standard + LLM add-on ≠
Enterprise** (Enterprise solo agrega búsqueda semántica/extractiva, más cara). Ver `search.tf`.
**Verificar 1er deploy nuevo (~5 min):** data store telco-kb con ambos solution types; engine
telco-search con SEARCH_ADD_ON_LLM; el data store handler del flow del agente apunta a telco-kb;
y un mensaje real al chat-bff GENERA (no no-match). Si el handler no auto-apunta, es el único
residual a automatizar/documentar.
**Fase/Tarea:** Fase 3 (que el bot responda) — el candado final del RAG.

## 2026-06-22 — El diseño de seguridad era sólido, pero el ESTADO DESPLEGADO no
**Contexto:** Auditoría de seguridad multi-agente (9 dimensiones, verificación adversarial).
**Qué aprendí:** El código del núcleo (sesión HMAC, orden de defensas, bcrypt, fail-closed de
budget) estaba bien. Los 2 hallazgos ALTOS no eran del código "bonito" sino de la frontera:
(1) la sanitización XSS existía para la carga de Markdown pero **NO** para la ruta del editor
TipTap (`publishDocument` guardaba el HTML del cliente tal cual → XSS almacenado + inyección
indirecta al RAG); (2) con `deploy_edge=false` el BFF y el panel interno quedaban con `allUsers`
y sin Cloud Armor, volviendo el rate-limit por IP evadible (XFF falsificable) → DoS de costos.
**Cómo lo aplico:** (a) El **servidor es la frontera de confianza**: sanear SIEMPRE el HTML del
editor server-side, no confiar en que el cliente mande HTML seguro; sanear también al renderizar
(defensa en profundidad para documentos viejos). (b) Que un control "exista en el repo" (Cloud
Armor en `network.tf`, sanitize en Markdown) **no implica que esté activo en la ruta/fase
desplegada** — auditar el estado vivo, no solo el código. (c) Los errores de la API que cobra
deben **reembolsar** el presupuesto (BUDGET-1), o forzar errores agota el cupo global de todos.
**Fase/Tarea:** Fase 4 (seguridad y despliegue). (remediación aplicada en código).

## 2026-06-22 — Borrar del bucket NO purgaba el data store: DOS bugs encadenados
**Contexto:** Al eliminar un documento en la app, se borraba de GCS pero seguía indexado en
Vertex AI Search y el bot lo seguía respondiendo.
**Qué aprendí (dos causas independientes):**
1. **`purgeDocuments` NO soporta filtrar por `id`.** El código purgaba con
   `purgeDocuments({ filter: 'id: ANY("<docId>")' })` → la API responde
   `400 INVALID_ARGUMENT: "Unsupported field in the filter query id"`. Para borrar UN
   documento por id hay que usar `deleteDocument({ name: '<parent>/documents/<docId>' })`
   (idempotente: tolerar NOT_FOUND/gRPC 5).
2. **Con SOFT-DELETE en el bucket, GCS no publica `OBJECT_DELETE`** en un `rm` normal (el
   objeto pasa a soft-deleted, no a borrado permanente). Lo verifiqué con una subscription
   temporal escuchando el topic de borrado: al hacer `rm`, **no llega ningún mensaje**. Por
   eso el trigger Eventarc de borrado nunca disparaba (aunque trigger+notificación+OIDC
   estaban bien). El finalize sí funciona porque OBJECT_FINALIZE no se ve afectado.
**Cómo lo aplico:** (a) Para purgar un doc del data store: `deleteDocument`, nunca
`purgeDocuments` con filtro `id`. (b) No depender del `OBJECT_DELETE` de GCS para la purga si
el bucket tiene soft-delete; en su lugar, que la app que borra **llame directo y autenticado
(OIDC)** a kb-sync para disparar la purga (Opción A: `ingestion@` con `run.invoker` sobre
kb-sync; token del metadata server con `audience=<url kb-sync>`). En GCP se pinga solo el
DELETE (Eventarc ya cubre el FINALIZE → evita doble import); en local, todo. (c) Verificar
end-to-end de verdad: un E2E reveló el 2º bug que el unit test no podía ver.
**Fase/Tarea:** Fase 3/4 (pipeline RAG + despliegue). Fijado en kb-sync `vertex.ts` y
`apps/ingestion/src/lib/gcs.ts`.

## 2026-07-17 — Correr Terraform en multi-cliente: el ADC es global y no sigue al CLI
**Contexto:** Primer despliegue en un proyecto/cuenta NUEVOS (`my-gcp-project-prod`,
`client-admin@example.com`). Escenario multi-cliente: **una cuenta de facturación por
cliente**; un cobro en el cliente equivocado sería inaceptable.
**Qué pasó / qué aprendí:** gcloud tiene **dos almacenes de credenciales independientes**:
(1) el del **CLI** (`gcloud auth login`, lo usan `gcloud`/`gsutil`/`bq`) y (2) el **ADC**
(`gcloud auth application-default login`, lo usan **Terraform** y las librerías cliente).
El **ADC es UN archivo global** (`~/.config/gcloud/application_default_credentials.json`) que
**NO cambia** al cambiar de cuenta/proyecto/configuración en el CLI. Resultado: el CLI ya era
`client-admin`, pero el ADC se había quedado en el cliente anterior (`admin@example.com`) y su
`quota_project_id` apuntaba al proyecto de OTRO cliente (`my-gcp-project`). Al intentar
`set-quota-project` saltó `does not have serviceusage.services.use` — que en realidad es la
**frontera de seguridad funcionando**: la identidad equivocada ni siquiera puede tocar el
proyecto. Insight de costos: **el cobro de un recurso siempre sigue al proyecto donde vive**
(`project = var.project_id`); el quota project solo etiqueta *uso de API* y encima el provider
lo pisa con `billing_project = var.project_id`. Un ADC viejo NO puede cobrar recursos a otro
cliente; el único riesgo real de cross-billing es crear recursos en el proyecto equivocado.
**Cómo lo aplico (runbook por cliente, ANTES de `terraform apply`):**
```bash
# 1) Alinear las DOS puertas a la cuenta+proyecto del cliente
gcloud config set account CUENTA_CLIENTE
gcloud config set project PROYECTO_CLIENTE
gcloud auth application-default login            # entrar con la MISMA cuenta del cliente
gcloud auth application-default set-quota-project PROYECTO_CLIENTE
# 2) Verificar identidad (CLI == ADC) y quota
gcloud config get-value account
TOKEN=$(gcloud auth application-default print-access-token); \
  curl -s "https://www.googleapis.com/oauth2/v3/tokeninfo?access_token=$TOKEN" | tr ',' '\n' | grep email
grep -o '"quota_project_id"[^,]*' ~/.config/gcloud/application_default_credentials.json
# 3) Verificar billing correcto + plan sin otros proyectos, LUEGO apply
gcloud billing projects describe PROYECTO_CLIENTE --format='value(billingAccountName,billingEnabled)'
terraform plan   # debe nombrar SOLO el proyecto del cliente
```
Regla de oro: **"application-default" = Terraform**; y las dos puertas (CLI y ADC) SIEMPRE con
la misma cuenta y el mismo proyecto del cliente en curso. Ver también la entrada 2026-06-04
(header de quota project).
**Fase/Tarea:** Fase 1 — despliegue en proyecto/cliente nuevo.

<!-- Próximas entradas: control de costos en Conversational Agents, latencia GCP
     hacia Ecuador, sorpresas de Eventarc/idempotencia, tuning de grounding en CX,
     uso de modelos de Claude por tipo de tarea, etc. -->
