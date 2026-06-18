# Manual de Implementación — Despliegue a GCP con Terraform

> Cómo lanzar TODO el proyecto en un proyecto GCP nuevo, usando **solo Terraform**
> (no tocas la consola a mano). Pensado para que **tú** ejecutes y nadie más toque
> tu producción. Arquitectura explicada en [MANUAL_ARQUITECTURA.md](MANUAL_ARQUITECTURA.md).

---

## Visión general — Despliegue en 2 fases

El despliegue se hace en **dos fases**, controladas por la variable `deploy_edge`.
Primero pruebas sin seguridad de borde; cuando funciona, activas el borde.

```
┌─ FASE 1: deploy_edge = false ──────────────────────────┐
│  ✅ Todo (Cloud Run, Firestore, Data Store, agente...) │
│  ✅ Servicios PÚBLICOS vía *.run.app  → para probar    │
│  ❌ Sin Load Balancer, sin Cloud Armor                 │
│  💰 Pruebas el flujo completo y ves la facturación     │
└────────────────────────────────────────────────────────┘
                         ↓ (cuando ya probaste y tienes dominios)
┌─ FASE 2: deploy_edge = true + dominios ────────────────┐
│  ✅ Añade Load Balancer + Cloud Armor (geo EC / IP)    │
│  ✅ Cierra el ingress (servicios solo accesibles vía LB)│
│  🔒 Producción segura                                  │
└────────────────────────────────────────────────────────┘
```

**Es el MISMO Terraform** — solo cambias una variable y re-aplicas. No se recrea
nada: la Fase 2 solo agrega el borde y ajusta el ingress (cambio en caliente).

| | FASE 1 (probar) | FASE 2 (asegurar) |
|---|---|---|
| `deploy_edge` | `false` | `true` |
| `chat_domain` / `ingesta_domain` | vacíos | tus subdominios |
| URLs | `*.run.app` (público) | tus dominios (vía LB) |
| Cloud Armor / LB | no | sí (geo EC + IP empresa) |
| Para qué | probar + ver costo | producción |

Detalle de cada fase en el [paso 4](#4-desplegar-la-infraestructura--en-2-fases).

---

## 0. Qué datos necesito de ti (para un proyecto nuevo)

Antes de desplegar, ten listos estos valores (van en `terraform.tfvars`):

| Dato | Ejemplo | De dónde sale |
|---|---|---|
| **project_id** | `telco-rag-prod` | Lo creas tú (paso 1) |
| **Billing account** | `01ABCD-...` | Tu cuenta de facturación (créditos $300) |
| **region** | `southamerica-west1` | Cercano a Ecuador |
| **kb_bucket_name** | `telco-kb-prod-2026` | Inventa uno **global y único** |
| **admin_email** | `admin@telco.com.ec` | El admin de la app de ingesta |
| **company_public_ips** | `["200.x.x.x/24"]` | IPs públicas de la empresa (para la ingesta) |
| **widget_allowed_origins** | `https://www.telco.com.ec` | Dominio donde irá el widget |
| **chat_domain** *(opcional)* | `chat.telco.com.ec` | Si tienes dominio para el chat |
| **ingesta_domain** *(opcional)* | `ingesta.telco.com.ec` | Si tienes dominio para el panel |
| **github_repo** | `DakyLabs/gcp-chat-rag-stream-data` | Tu repo (para CI/CD) |

> Los dominios son **opcionales**: si los dejas vacíos, se despliega sin Load
> Balancer y usas las URLs internas primero. Los agregas después.

---

## 1. Crear el proyecto y enlazar billing (una sola vez, manual)

Esto es lo ÚNICO manual (Terraform no crea el proyecto para no necesitar permisos de organización):

```bash
# Crear el proyecto
gcloud projects create telco-rag-prod --name="Telco RAG Prod"

# Enlazar tu cuenta de facturación (la de los $300)
gcloud billing accounts list   # copia el ACCOUNT_ID
gcloud billing projects link telco-rag-prod --billing-account=ACCOUNT_ID

# Apuntar gcloud al nuevo proyecto
gcloud config set project telco-rag-prod
```

---

## 2. Preparar el estado de Terraform (una vez)

```bash
# Bucket para guardar el estado de Terraform (recomendado)
gcloud storage buckets create gs://telco-rag-prod-tfstate --location=US

# Editar infra/terraform/versions.tf → descomentar el bloque backend "gcs"
```

---

## 3. Configurar variables

```bash
cd infra/terraform
cp terraform.tfvars.example terraform.tfvars
# Editar terraform.tfvars con TUS valores (los de la tabla del paso 0)
```

---

## 4. Desplegar la infraestructura — EN 2 FASES

El despliegue está pensado en **dos fases** con la variable `deploy_edge`:

### FASE 1 — Sin LB ni Cloud Armor (probar)

Con `deploy_edge = false` (el default) en tu `terraform.tfvars`:

```bash
terraform init       # descarga los providers
terraform validate   # valida la sintaxis
terraform plan       # MUESTRA qué va a crear (revísalo)
terraform apply      # crea todo (te pide confirmación)
```

Crea: APIs, bucket, Firestore, Artifact Registry, BigQuery, Secret Manager,
Data Store + App de Chat, las 3 SAs, los 3 Cloud Run **públicos vía `*.run.app`**,
Eventarc y WIF. **SIN** Load Balancer ni Cloud Armor. Ideal para probar y ver la
facturación. Sigue con los pasos 5-7 y prueba con las URLs `*.run.app`
(`terraform output`).

### FASE 2 — Activar el borde (seguridad)

Cuando ya probaste y tienes los dominios, edita `terraform.tfvars`:
```hcl
deploy_edge    = true
chat_domain    = "chat.telco.com.ec"
ingesta_domain = "ingesta.telco.com.ec"
company_public_ips = ["TU.IP.REAL/32"]
```
Y aplica de nuevo:
```bash
terraform plan    # verás que AÑADE el LB + Cloud Armor y CIERRA el ingress
terraform apply
```

Esto crea el Load Balancer + Cloud Armor (geo EC para el chat, IPs empresa para la
ingesta) y cambia el ingress de Cloud Run a "solo vía LB". Apunta tu DNS a la IP del
LB (`terraform output lb_ip`). **El mismo Terraform, solo cambia una variable.**

> Al terminar, `terraform output` te da: el ID del Data Store, el agente Dialogflow,
> las URLs, la IP del LB y los datos para el CI.

---

## 5. Cargar los secretos (valores, no en el state)

```bash
echo -n "$(openssl rand -base64 32)" | gcloud secrets versions add session-signing-key --data-file=-
echo -n "$(openssl rand -base64 32)" | gcloud secrets versions add auth-secret --data-file=-
```

---

## 6. Construir y subir las imágenes de los contenedores

Las imágenes reales reemplazan al placeholder. **Procedimiento recomendado:**

### Opción A — Manual (la primera vez, para entender)
```bash
PROJECT=telco-rag-prod; REGION=southamerica-west1
AR=$REGION-docker.pkg.dev/$PROJECT/containers
gcloud auth configure-docker $REGION-docker.pkg.dev

# Construir y subir cada imagen (para amd64, que es lo que usa Cloud Run)
docker build --platform=linux/amd64 -t $AR/chat-bff:v1   services/chat-bff   && docker push $AR/chat-bff:v1
docker build --platform=linux/amd64 -t $AR/kb-sync:v1    services/kb-sync    && docker push $AR/kb-sync:v1
docker build --platform=linux/amd64 -t $AR/ingestion:v1  apps/ingestion      && docker push $AR/ingestion:v1

# Desplegar cada imagen a su servicio
gcloud run deploy chat-bff   --image=$AR/chat-bff:v1   --region=$REGION
gcloud run deploy kb-sync    --image=$AR/kb-sync:v1    --region=$REGION
gcloud run deploy ingestion  --image=$AR/ingestion:v1  --region=$REGION
```

### Opción B — CI/CD automático (recomendado para producción) → ver paso 8

---

## 7. Afinar el agente (consola, una vez)

El playbook del agente se afina en la consola de Conversational Agents (no es
Terraform): instrucciones concisas, "responde solo desde el Data Store, no expongas
tu razonamiento". Ver [FASE3_CONEXION_AGENTE.md](FASE3_CONEXION_AGENTE.md).

---

## 8. Actualizaciones y CI/CD — el mejor procedimiento

### ¿Cómo se despliegan actualizaciones en Cloud Run?

Cloud Run usa **revisiones**: cada deploy crea una revisión nueva con **cero
downtime**. El tráfico pasa a la nueva; si algo falla, **rollback instantáneo** a la
anterior. Nunca se "rompe" en caliente.

```bash
# Actualizar = subir imagen nueva + deploy (crea una revisión)
docker build --platform=linux/amd64 -t $AR/chat-bff:v2 services/chat-bff && docker push $AR/chat-bff:v2
gcloud run deploy chat-bff --image=$AR/chat-bff:v2 --region=$REGION

# Rollback si la v2 falla
gcloud run services update-traffic chat-bff --to-revisions=chat-bff-v1=100 --region=$REGION
```

### ¿Hay una opción para conectar un repositorio a Cloud Run? — SÍ, dos formas

| Forma | Cómo | Cuándo |
|---|---|---|
| **a) Cloud Run "Continuous deployment"** | En la consola de Cloud Run → "Set up continuous deployment" → conectas GitHub → Cloud Build construye y despliega en cada push | Lo más fácil; usa Cloud Build por detrás |
| **b) GitHub Actions + WIF** ⭐ | El workflow construye y despliega usando Workload Identity Federation (sin llaves) | **Recomendado**: más control, sin secretos, ya lo tenemos en Terraform |

**Recomendado: opción (b)** — sin llaves long-lived (regla de seguridad del proyecto).
Terraform ya creó el WIF y el SA deployer. Solo configura los secrets del repo:

```bash
terraform output wif_provider   # → secret WIF_PROVIDER en GitHub
terraform output deployer_sa    # → secret WIF_SERVICE_ACCOUNT en GitHub
```

Pon esos dos como **GitHub repo secrets** y el workflow `.github/workflows/deploy.yml`
(en el roadmap T-401) construirá y desplegará en cada push a `main`. Así:
```
git push → GitHub Actions construye las imágenes → despliega a Cloud Run (revisión nueva)
```

> Con esto, **tú nunca tocas la consola**: cambias código, haces push, y se despliega solo.

---

## 9. Verificar

```bash
terraform output chat_bff_url     # probar el chat (vía LB si hay dominio)
terraform output ingestion_url    # el panel (solo IPs empresa)
# Publicar un documento en la ingesta → preguntar al chat → debe responder
```

---

## Notas importantes

- **Yo (la IA) NO toco tu consola de producción.** Todo este flujo lo ejecutas tú.
  Terraform es declarativo: describe el estado deseado y GCP lo crea.
- Algunos recursos de Vertex AI Search en Terraform son del **provider beta** y
  pueden requerir ajustes menores; por eso corre `terraform plan` y revísalo antes
  de `apply`. Si un recurso da error de schema, se ajusta y se vuelve a plan.
- **IAP** (login en la ingesta) requiere configurar el OAuth consent screen una vez
  en consola; después se referencia en Terraform.
- Para **multi-tenant** o un segundo cliente: copias `terraform.tfvars` con otros
  valores y `terraform apply` en otro proyecto → infraestructura idéntica.
