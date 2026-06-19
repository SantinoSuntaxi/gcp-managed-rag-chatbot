# Estado actual del proyecto — Punto de retomada

> Nota de handoff para continuar el trabajo. Última sesión: 2026-06-19.
> Próxima sesión: **subir las 3 imágenes a Cloud Run (us-east1) → sembrar admin → probar el pipeline**.

---

## 🚀 ESTADO: infra DESPLEGADA en `my-gcp-project` / `us-east1` (Fase 1)

Migración `southamerica-west1` → `us-east1` **completa** (`terraform apply` → outputs OK).
Falta solo subir las imágenes reales (hoy corren la placeholder) y sembrar el admin.

| Recurso | Valor |
|---|---|
| Proyecto / Región | `my-gcp-project` / `us-east1` |
| chat-bff | `https://chat-bff-XXXXXXXX-ue.a.run.app` |
| ingestion | `https://ingestion-XXXXXXXX-ue.a.run.app` |
| Artifact Registry | `us-east1-docker.pkg.dev/my-gcp-project/containers` |
| Agente Dialogflow | `00000000-0000-0000-0000-000000000002` |
| Data Store | `telco-kb` (location `global`) |
| WIF pool | `github-pool-2` |

> La migración dejó lecciones: el `destroy` abandona la Firestore sin `deletion_policy=DELETE`,
> y recrear en el mismo proyecto choca con soft-deletes (WIF ~30 días, Data Store "being deleted").
> Todo documentado en manual **sección 10** y LECCIONES (2026-06-18).

### ▶️ Para RETOMAR (subir imágenes + sembrar admin)

```bash
cd "/path/to/gcp-chat-rag-stream-data"
PROJECT=my-gcp-project; REGION=us-east1
AR=$REGION-docker.pkg.dev/$PROJECT/containers
gcloud auth configure-docker $REGION-docker.pkg.dev

docker build --platform=linux/amd64 -t $AR/chat-bff:v1  services/chat-bff  && docker push $AR/chat-bff:v1
docker build --platform=linux/amd64 -t $AR/kb-sync:v1   services/kb-sync   && docker push $AR/kb-sync:v1
docker build --platform=linux/amd64 -t $AR/ingestion:v1 apps/ingestion     && docker push $AR/ingestion:v1

gcloud run deploy chat-bff  --image=$AR/chat-bff:v1  --region=$REGION
gcloud run deploy kb-sync   --image=$AR/kb-sync:v1   --region=$REGION
gcloud run deploy ingestion --image=$AR/ingestion:v1 --region=$REGION
```

Luego sembrar admin (paso 6.1 del manual):
```bash
cd apps/ingestion
GOOGLE_CLOUD_PROJECT=my-gcp-project ADMIN_EMAIL=admin@example.com \
  ADMIN_PASSWORD='PonClaveFuerte!' npx tsx scripts/seed.ts
cd ../..
```

> Las 3 imágenes están **validadas en local** (compilan + arrancan). El build amd64 en Mac
> usa QEMU → la ingesta tarda varios minutos, es normal.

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
PROJECT=my-gcp-project; REGION=us-east1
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
