# Estado actual del proyecto — Punto de retomada

> Nota de handoff para continuar el trabajo. Última sesión: 2026-06-18.
> Próxima sesión: **subir las imágenes reales a Cloud Run + sembrar admin + probar el pipeline en prod**.

---

## 🚀 HITO: infraestructura desplegada en GCP (proyecto nuevo `my-gcp-project`)

Todo el Terraform (`infra/terraform/`) se aplicó con éxito en el proyecto **nuevo**
`my-gcp-project` — **Fase 1** (sin Load Balancer ni Cloud Armor todavía).
`Apply complete! Resources: 2 added, 3 changed, 0 destroyed.`

| Recurso | Valor |
|---|---|
| Proyecto GCP (PROD) | `my-gcp-project` |
| Región | `southamerica-west1` |
| chat-bff URL | `https://chat-bff-XXXXXXXX-tl.a.run.app` |
| ingestion URL | `https://ingestion-XXXXXXXX-tl.a.run.app` |
| Agente Dialogflow | `9e7ab660-92e7-4fed-b6ba-6807ea48216e` |
| Data Store | `telco-kb` |
| Artifact Registry | `southamerica-west1-docker.pkg.dev/my-gcp-project/containers` |
| Bucket KB | `my-gcp-project-kb` |

**⚠️ Falta para que responda (siguiente sesión):**
1. Los 3 Cloud Run corren la **imagen placeholder** (`hello`). Hay que construir y subir
   las imágenes reales → **paso 6 de [MANUAL_IMPLEMENTACION.md](MANUAL_IMPLEMENTACION.md)**.
2. **Sembrar el admin** en la Firestore real (prod NO auto-siembra) → **paso 6.1** del manual.
3. Ajustar `widget_allowed_origins` (hoy es `https://example.com` placeholder) al origen real
   y `terraform apply` cuando se pruebe el widget.
4. Publicar un documento → preguntar al chat → verificar respuesta end-to-end.

> El `Dockerfile` de la ingesta se cambió de **pnpm a npm** (el `standalone` de Next rompe
> con los symlinks de pnpm). Ver [LECCIONES_APRENDIDAS.md](LECCIONES_APRENDIDAS.md) (2026-06-18).

---

## 🧪 Lo de abajo es el entorno LOCAL/DEMO (proyecto viejo `my-gcp-project-dev`)

> Sigue siendo válido para desarrollo local en Docker. El proyecto **de producción**
> es el de arriba (`my-gcp-project`). No confundir los dos.

---

## ✅ Lo que YA funciona (verificado end-to-end con GCP real)

```
Navegador (widget burbuja) → chat-bff (sesión+límites+budget) → Conversational Agents → Data Store
       ↑                                                                                      ↑
Editor (TipTap) → GCS real → kb-sync → Vertex AI Search ────────────────────────────────────┘
```

- **App de ingesta** (Next.js + TipTap): login con roles, editor con plantillas,
  imágenes (botón/paste/drag), metadata, vista previa. Corre en `localhost:3002`.
- **Auth + usuarios + auditoría**: Firestore (emulador local).
- **Pipeline a Vertex AI Search**: kb-sync genera JSONL con metadata e importa al
  Data Store real. **Probado end-to-end con `my-gcp-project-dev`.**
- **🆕 Chatbot RESPONDE de verdad** (Fase 3): el `chat-bff` (APP_MODE=gcp) llama al
  agente real `my-chat-agent` y responde con el contenido del bucket. Ver
  [FASE3_CONEXION_AGENTE.md](FASE3_CONEXION_AGENTE.md).
- **🆕 Widget probado en navegador**: burbuja flotante en `http://localhost:5500/demo.html`.
- **🆕 Contadores en Firestore** (no Redis — ADR-0009): rate-limit/budget verificados.
- **Controles de abuso del BFF**: 3000/día, 10/sesión,
  20/min por IP.

---

## 🔌 Estado de la conexión a GCP (IMPORTANTE)

El `docker-compose.yml` está en **MODO HÍBRIDO** (commiteado así):

| Servicio | Modo actual | Apunta a |
|---|---|---|
| `kb-sync` | ☁️ **gcp real** | Data Store `my-kb-datastore_0000000000000` |
| `ingestion` | bucket real | `my-kb-bucket-dev` (GCS real) |
| `firestore` | 🖥️ emulador local | usuarios/auditoría (no toca GCP) |
| `redis`, `chat-bff` | 🖥️ local | mock Dialogflow todavía |

**Depende de `gcp-key.json`** (raíz del proyecto). Este archivo:
- ✅ Existe en tu Mac (`2371 bytes`, permisos `0600`)
- ✅ Está en `.gitignore` — **NO se subió a GitHub** (es secreto)
- ⚠️ **Solo existe en tu Mac.** Si clonas el repo en otra máquina, hay que
  regenerarlo (ver `docs/GCP_SETUP.md` paso 7). Sin él, los contenedores
  `kb-sync` e `ingestion` no arrancan (falla el montaje del volumen).

---

## 🔄 Cómo retomar mañana

### Si los contenedores siguen corriendo
```bash
cd "/path/to/gcp-chat-rag-stream-data"
docker compose ps          # ver qué sigue arriba
```

### Si están apagados (reiniciaste el Mac, etc.)
```bash
cd "/path/to/gcp-chat-rag-stream-data"

# 1. Verificar que la llave existe
ls -la gcp-key.json        # debe existir; si no → regenerar (GCP_SETUP.md paso 7)

# 2. (Si el token de gcloud expiró) re-loguear
gcloud auth login --no-launch-browser

# 3. Levantar todo
docker compose up -d

# 4. Verificar
curl http://localhost:8081/healthz   # kb-sync → {"ok":true,"mode":"gcp"}
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3002/   # ingesta → 307
```

### Probar que el pipeline sigue vivo
```bash
./scripts/check-pipeline.sh content/planes-internet/plan-fibra-enero-2026.html
```

---

## 🔑 Datos clave del proyecto

| Dato | Valor |
|---|---|
| Proyecto GCP | `my-gcp-project-dev` |
| Bucket | `my-kb-bucket-dev` |
| Data Store ID | `my-kb-datastore_0000000000000` |
| Service Account | `kb-ingesta@my-gcp-project-dev.iam.gserviceaccount.com` |
| Repo GitHub | `DakyLabs/gcp-chat-rag-stream-data` |
| App local | http://localhost:3002 (admin@telco.local / Admin12345!) |
| Puertos | ingesta 3002, bff 8080, kb-sync 8081, firestore 8085, redis 6380, gcs 4443 |

---

## 📋 Próximos pasos (en orden) — para `my-gcp-project` (PROD)

### 1. Subir las imágenes reales (que el bot responda en prod) ← AQUÍ ESTAMOS
Paso 6 de [MANUAL_IMPLEMENTACION.md](MANUAL_IMPLEMENTACION.md):
```bash
PROJECT=my-gcp-project; REGION=southamerica-west1
AR=$REGION-docker.pkg.dev/$PROJECT/containers
gcloud auth configure-docker $REGION-docker.pkg.dev
docker build --platform=linux/amd64 -t $AR/chat-bff:v1  services/chat-bff  && docker push $AR/chat-bff:v1
docker build --platform=linux/amd64 -t $AR/kb-sync:v1   services/kb-sync   && docker push $AR/kb-sync:v1
docker build --platform=linux/amd64 -t $AR/ingestion:v1 apps/ingestion     && docker push $AR/ingestion:v1
gcloud run deploy chat-bff  --image=$AR/chat-bff:v1  --region=$REGION
gcloud run deploy kb-sync   --image=$AR/kb-sync:v1   --region=$REGION
gcloud run deploy ingestion --image=$AR/ingestion:v1 --region=$REGION
```

### 2. Sembrar el admin en la Firestore real (paso 6.1 del manual)
```bash
cd apps/ingestion
GOOGLE_CLOUD_PROJECT=my-gcp-project ADMIN_EMAIL=admin@example.com \
  ADMIN_PASSWORD='ClaveFuerte!' npx tsx scripts/seed.ts
cd ../..
```

### 3. Verificar end-to-end
Entrar al panel (ingestion URL) → publicar un documento → preguntar al chat → debe responder.

### 4. Afinar el playbook del agente (consola, una vez)
Que responda **solo** desde el Data Store y no exponga su razonamiento.
Ver [FASE3_CONEXION_AGENTE.md](FASE3_CONEXION_AGENTE.md).

### 5. (Fase 2) Activar el borde de seguridad
Cuando ya responda: `deploy_edge=true` + dominios en `terraform.tfvars` → `terraform apply`
crea el Global HTTPS LB + Cloud Armor (geo EC, rate-based ban, allowlist de IPs de la empresa)
y cierra las URLs `*.run.app` (pasan a internas). Ver [FASE4_SEGURIDAD_DESPLIEGUE.md](FASE4_SEGURIDAD_DESPLIEGUE.md).

---

## 🧠 Recordatorios de cómo trabajamos

- **Modelos:** Sonnet para implementar, Opus para arquitectura/seguridad. Yo te aviso.
- **Cada cambio:** commit con Conventional Commits + push a GitHub.
- **Documentación viva:** `docs/GCP_SETUP.md` (setup), `docs/COMANDOS_GCP.md` (comandos),
  `docs/PIPELINE_COMO_FUNCIONA.md` (cómo funciona), `docs/LECCIONES_APRENDIDAS.md` (baches).
- **Verificación local antes de GCP:** todo se prueba en Docker primero.

---

## ⚠️ Lo único a vigilar

1. **`gcp-key.json` es tu única copia local** de la credencial. No la borres. Si se
   pierde, se regenera (GCP_SETUP.md paso 7) — no es catastrófico.
2. **El modo híbrido gasta cuota real de GCP** al publicar (importaciones a Vertex).
   Es bajo costo, pero si no vas a probar, puedes parar kb-sync: `docker compose stop kb-sync`.
3. **No commitear nunca** `gcp-key.json` ni `.env` (ya están en `.gitignore`).
