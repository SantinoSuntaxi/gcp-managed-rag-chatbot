# GCP Setup — Chatbot RAG Telco

> Manual vivo. Cada vez que algo falle o funcione diferente a lo documentado,
> actualiza la sección correspondiente con lo que realmente ocurrió.
> Última actualización: 2026-06-03 — verificado en Mac mini, proyecto my-gcp-project-dev.

---

## Índice

1. [Instalar gcloud CLI](#1-instalar-gcloud-cli)
2. [Login en Google Cloud](#2-login-en-google-cloud)
3. [Configurar el proyecto](#3-configurar-el-proyecto)
4. [Crear el Service Account](#4-crear-el-service-account)
5. [Darle permisos a Vertex AI Search](#5-darle-permisos-a-vertex-ai-search)
6. [Darle permisos al bucket de GCS](#6-darle-permisos-al-bucket-de-gcs)
7. [Descargar la clave JSON](#7-descargar-la-clave-json)
8. [Crear el Data Store en GCP](#8-crear-el-data-store-en-gcp)
9. [Activar modo híbrido en Docker](#9-activar-modo-híbrido-en-docker)
10. [Verificar el pipeline completo](#10-verificar-el-pipeline-completo)
11. [Troubleshooting — lo que falló y cómo se resolvió](#11-troubleshooting)

---

## 1. Instalar gcloud CLI

**Qué hace:** instala el SDK de Google Cloud en tu Mac para poder administrar
recursos de GCP desde la terminal.

```bash
brew install --cask google-cloud-sdk
```

Cierra y vuelve a abrir la terminal para que tome efecto.

**Verificar que funcionó:**
```bash
gcloud --version
# Google Cloud SDK 500.x.x o superior
```

---

## 2. Login en Google Cloud

**Qué hace:** autentica tu cuenta de Google en la CLI. Genera un token OAuth
que gcloud usa para todas las operaciones siguientes.

### ⚠️ Problema conocido — Puerto 8085 ocupado por el emulador de Firestore

Si tienes el stack de Docker corriendo (`docker compose up`), el emulador de
Firestore ocupa el puerto `8085`. Cuando `gcloud auth login` intenta recibir
el callback de OAuth en `localhost:8085`, el emulador intercepta la respuesta
y el login nunca se completa (la terminal se queda colgada, el browser muestra "0k").

**✅ Solución verificada — usar `--no-launch-browser`:**

```bash
gcloud auth login --no-launch-browser
```

Este modo:
1. Imprime una URL larga en la terminal
2. Tú la abres manualmente en el browser (cualquier browser)
3. Te logueas con la cuenta Google que tiene acceso al proyecto
4. El browser muestra un **código de autorización**
5. Copias ese código y lo pegas en la terminal donde pide "Enter authorization code"

**Verificar que funcionó:**
```bash
gcloud config list
# Debe mostrar tu email en account = tu-email@gmail.com
```

---

## 3. Configurar el proyecto

**Qué hace:** le dice a gcloud qué proyecto de GCP usar en todos los comandos
siguientes. Sin esto, los comandos fallan o se ejecutan en el proyecto equivocado.

```bash
gcloud config set project my-gcp-project-dev
```

**Verificar que funcionó:**
```bash
gcloud config get project
# my-gcp-project-dev
```

---

## 4. Crear el Service Account

**Qué es un Service Account:** una "identidad" de máquina (no de persona) que
la app usa para autenticarse con GCP. En vez de usar tus credenciales personales
en la app, la app usa las del Service Account. Así:
- Si la clave se filtra, solo afecta ese SA (no tu cuenta personal)
- En producción (Cloud Run) no se necesita clave — el SA se adjunta directamente
- Puedes revocar acceso sin afectar otras apps

```bash
gcloud iam service-accounts create kb-ingesta \
  --project=my-gcp-project-dev \
  --display-name="KB Ingesta — app local y Cloud Run"
```

**Qué crea:** un Service Account con email:
```
kb-ingesta@my-gcp-project-dev.iam.gserviceaccount.com
```

**Verificar que funcionó:**
```bash
gcloud iam service-accounts list --project=my-gcp-project-dev
# Debe aparecer kb-ingesta@my-gcp-project-dev.iam.gserviceaccount.com
```

---

## 5. Darle permisos a Vertex AI Search

**Qué hace:** le da al Service Account el rol `discoveryengine.editor` en el
proyecto. Este rol permite:
- `importDocuments` — importar/actualizar documentos en el Data Store
- `purgeDocuments` — eliminar documentos del Data Store
- Leer el estado del Data Store

Sin este permiso, kb-sync recibe `PERMISSION_DENIED` al intentar importar.

```bash
gcloud projects add-iam-policy-binding my-gcp-project-dev \
  --member="serviceAccount:kb-ingesta@my-gcp-project-dev.iam.gserviceaccount.com" \
  --role="roles/discoveryengine.editor"
```

**Verificar que funcionó:**
```bash
gcloud projects get-iam-policy my-gcp-project-dev \
  --flatten="bindings[].members" \
  --filter="bindings.members:kb-ingesta" \
  --format="table(bindings.role)"
# Debe mostrar: roles/discoveryengine.editor
```

---

## 6. Darle permisos al bucket de GCS

**Qué hace:** le da al Service Account el rol `storage.objectAdmin` sobre el
bucket `my-kb-bucket-dev`. Este rol permite:
- Leer objetos (kb-sync lee el `.meta.json` para construir el JSONL)
- Escribir objetos (la app de ingesta sube los `.html` y `.meta.json`)
- Escribir objetos de import (kb-sync escribe el JSONL en `import/`)
- Listar objetos (para la lista de documentos en la UI)

Sin este permiso, la app recibe `403 Forbidden` al intentar subir documentos
o kb-sync recibe error al leer el `.meta.json`.

```bash
gcloud storage buckets add-iam-policy-binding gs://my-kb-bucket-dev \
  --member="serviceAccount:kb-ingesta@my-gcp-project-dev.iam.gserviceaccount.com" \
  --role="roles/storage.objectAdmin"
```

**Verificar que funcionó:**
```bash
gcloud storage buckets get-iam-policy gs://my-kb-bucket-dev
# Debe aparecer kb-ingesta@... con roles/storage.objectAdmin
```

---

## 7. Descargar la clave JSON

**Qué hace:** genera una clave privada del Service Account en formato JSON y la
guarda localmente. Esta clave es la que montamos en Docker para que la app se
autentique como el Service Account.

⚠️ **Importante:** esta clave da acceso completo al Service Account. Está en
`.gitignore` — nunca debe subirse al repositorio.

```bash
cd "/path/to/gcp-chat-rag-stream-data"

gcloud iam service-accounts keys create ./gcp-key.json \
  --iam-account=kb-ingesta@my-gcp-project-dev.iam.gserviceaccount.com
```

**Verificar que funcionó:**
```bash
ls -la gcp-key.json
# -rw------- ... gcp-key.json   (debe tener contenido, tamaño > 2KB)

cat gcp-key.json | grep '"type"'
# "type": "service_account"
```

---

## 8. Crear el Data Store en GCP

**URL:** [console.cloud.google.com → Vertex AI Search → Data Stores](https://console.cloud.google.com)

### Configuración verificada y funcionando:

| Pantalla | Opción | Valor elegido | Por qué |
|---|---|---|---|
| Source | Tipo de fuente | Cloud Storage | El contenido vive en GCS |
| Data | Tipo de dato | **Documents with Metadata (RAG)** | Permite metadata filtrable (precio, vigencia) |
| Data | Synchronization | **One time** | kb-sync maneja los updates via API (más rápido y controlado) |
| Configuration | Data store name | `data-store-chatbot-rag-stream` | — |
| Configuration | Document parser | **Layout Parser** | Entiende estructura HTML (H1/H2/tablas) de TipTap |
| Configuration | Table annotation | ✅ Activado | Indexa tablas de precios correctamente |
| Configuration | Image annotation | ✅ Activado | Extrae texto de imágenes promocionales |
| Configuration | Gemini enhancement | ❌ NO | Preview — riesgo de baja |
| Configuration | Advanced chunking | ✅ **800 tokens** | Más contexto por chunk para respuestas completas |
| Configuration | Include ancestor headings | ✅ Activado | El chunk mantiene el contexto del encabezado padre |
| Configuration | Exclude from generative AI | ❌ NO | Necesario para que el chatbot genere respuestas |

### Data Store creado:
```
ID:   my-kb-datastore_0000000000000
Name: data-store-chatbot-rag-stream
```

### ⚠️ "Data import failed" al crear — es normal

El Data Store se crea apuntando al bucket vacío. GCP intenta una importación
inicial, encuentra nada, y reporta "failed". **El Data Store queda funcional.**
Los documentos los importa kb-sync uno por uno cuando el editor publica.
No es necesario reintentar ni recrear el Data Store.

---

## 9. Activar modo híbrido en Docker

El `docker-compose.yml` ya tiene los valores configurados para el proyecto real.
Solo necesitas que `gcp-key.json` exista (paso 7).

```bash
cd "/path/to/gcp-chat-rag-stream-data"

# Rebuild de los servicios que cambiaron a modo GCP real
docker compose build kb-sync ingestion

# Levantar todo el stack
docker compose up -d
```

**Qué usa GCP real y qué sigue en local:**

| Servicio | Modo | Dónde |
|---|---|---|
| GCS (bucket de contenido) | ☁️ **GCP real** | `my-kb-bucket-dev` |
| Vertex AI Search | ☁️ **GCP real** | Data Store creado en paso 8 |
| Firestore (usuarios/audit) | 🖥️ Emulador local | No toca GCP |
| Redis | 🖥️ Contenedor local | No toca GCP |
| Dialogflow/Conversational Agents | 🖥️ Mock | Fase 3 del roadmap |

---

## 10. Verificar el pipeline completo

### 10.1 Verificar que kb-sync conecta con GCP

```bash
curl http://localhost:8081/healthz
# {"ok":true,"mode":"gcp"}   ← debe decir "gcp", no "local"
```

### 10.2 Publicar un documento de prueba

1. Abrir **http://localhost:3002**
2. Login: `admin@telco.local` / `Admin12345!`
3. Elegir plantilla **"📦 Plan / Servicio"**
4. Completar: título, slug (ej. `fibra-100-test`), categoría, precio `35`, vigencia hasta `2026-12-31`
5. Escribir contenido en el editor
6. Clic **"Publicar en bucket"**

### 10.3 Verificar que kb-sync procesó el documento

```bash
docker compose logs kb-sync -f
```

Debes ver:
```
[vertex] importado <sha1-hash> (con metadata)
```

Si ves error, consultar sección 11.

### 10.4 Verificar en la consola de GCP

En [Vertex AI Search → tu Data Store → Documents](https://console.cloud.google.com):
el documento debe aparecer en 1-5 minutos.

---

## 11. Troubleshooting

### ❌ `gcloud auth login` — terminal se queda colgada, browser muestra "0k"

**Causa:** el puerto 8085 está ocupado por el emulador de Firestore en Docker.
El callback de OAuth va al emulador en vez de gcloud.

**✅ Solución:** usar `--no-launch-browser` y pegar el código manualmente.
```bash
gcloud auth login --no-launch-browser
```

---

### ❌ `You do not currently have an active account selected`

**Causa:** no hay sesión activa de gcloud.

**✅ Solución:**
```bash
gcloud auth login --no-launch-browser
```

---

### ❌ `PERMISSION_DENIED` en kb-sync al importar a Vertex

**Causa:** el Service Account no tiene el rol `discoveryengine.editor`.

**✅ Solución:** repetir el paso 5. Verificar con:
```bash
gcloud projects get-iam-policy my-gcp-project-dev \
  --flatten="bindings[].members" \
  --filter="bindings.members:kb-ingesta" \
  --format="table(bindings.role)"
```

---

### ❌ `403 Forbidden` al subir documentos desde la app de ingesta

**Causa:** el Service Account no tiene permisos sobre el bucket.

**✅ Solución:** repetir el paso 6.

---

### ❌ `gcp-key.json: No such file or directory` al levantar Docker

**Causa:** no se descargó la clave del Service Account.

**✅ Solución:** repetir el paso 7.

---

### ❌ El documento no aparece en el Data Store después de publicar

**Causas posibles (revisar en orden):**

1. Verificar que kb-sync está en modo `gcp`:
   ```bash
   curl http://localhost:8081/healthz
   # debe decir: "mode":"gcp"
   ```

2. Revisar logs de kb-sync por errores:
   ```bash
   docker compose logs kb-sync --tail 20
   ```

3. El documento puede tardar hasta 5 minutos en aparecer indexado en Vertex.
   Esperar y recargar la consola de GCP.

4. Verificar que el JSONL se escribió en el bucket:
   ```bash
   gcloud storage ls gs://my-kb-bucket-dev/import/
   # deben aparecer archivos .jsonl
   ```

---

### ❌ `Data import failed` al crear el Data Store

**Causa:** el bucket estaba vacío al momento de crear el Data Store.

**✅ No es un error real.** El Data Store se creó correctamente. Los documentos
los importa kb-sync uno por uno cuando el editor publica. No recrear el Data Store.

---

## Referencia rápida

### Valores del proyecto

| Variable | Valor |
|---|---|
| `GCP_PROJECT_ID` | `my-gcp-project-dev` |
| `KB_BUCKET` | `my-kb-bucket-dev` |
| `VERTEX_DATASTORE_ID` | `my-kb-datastore_0000000000000` |
| `VERTEX_DATASTORE_LOCATION` | `global` |
| Service Account | `kb-ingesta@my-gcp-project-dev.iam.gserviceaccount.com` |
| Clave local | `./gcp-key.json` (gitignored) |

### Comandos frecuentes

```bash
# Ver logs del pipeline en tiempo real
docker compose logs kb-sync -f

# Verificar modo de kb-sync
curl http://localhost:8081/healthz

# Ver documentos en el bucket
gcloud storage ls gs://my-kb-bucket-dev/content/

# Ver archivos JSONL generados por kb-sync
gcloud storage ls gs://my-kb-bucket-dev/import/

# Listar documentos en el Data Store
gcloud alpha discovery-engine documents list \
  --project=my-gcp-project-dev \
  --location=global \
  --data-store=my-kb-datastore_0000000000000 \
  --branch=default_branch \
  --collection=default_collection

# Rotar la clave del Service Account (si se filtró)
gcloud iam service-accounts keys create ./gcp-key-new.json \
  --iam-account=kb-ingesta@my-gcp-project-dev.iam.gserviceaccount.com
# Luego mover: mv gcp-key-new.json gcp-key.json
# Y reiniciar: docker compose up -d kb-sync ingestion
```
