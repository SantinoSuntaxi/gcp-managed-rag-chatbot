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

## Atajo: `deploy.sh` (proyecto de prueba en casi un comando)

Para un **proyecto nuevo de prueba**, el script [`deploy.sh`](../deploy.sh) (en la raíz)
hace **automáticamente los pasos 4, 5, 6 y 6.1** de este manual, en orden:

1. `terraform apply` (1ra pasada — los Cloud Run fallan por secretos vacíos, es normal).
2. Carga los **2 secretos** con valores aleatorios fuertes.
3. `terraform apply` (2da pasada — ahora los Cloud Run sí se crean).
4. **Build + push + deploy** de las 3 imágenes (`chat-bff`, `kb-sync`, `ingestion`, amd64).
5. **Siembra el admin** (te pide email y contraseña).

```bash
# Prerrequisitos: pasos 0, 1 y 3 de este manual (crear proyecto + billing + editar tfvars)
gcloud config set project TU_PROYECTO_NUEVO
gcloud auth login && gcloud auth application-default login
./deploy.sh
# Al final imprime el <script> del widget con la URL nueva del BFF (paso 7/9).
```

> ⚠️ Usa `terraform apply -auto-approve` → **solo para pruebas**. Para **producción**,
> sigue los pasos 4–6 a mano y revisa el `plan`. La Fase 2 (borde/Cloud Armor) **no**
> la toca el script: eso se hace aparte (paso 4, FASE 2).

Si prefieres entender cada paso o vas a producción, ignora el atajo y sigue el manual completo abajo.

### Dos proyectos en paralelo (comparar sin tocar el que funciona)

Para desplegar un proyecto **nuevo** sin arriesgar el que ya funciona, lo crítico es **aislar
el state de Terraform**: cada proyecto, su propio state. El provider apunta a `project_id` de
tfvars, así que **cambiar solo gcloud NO basta** — el state es lo que manda (si reusas el state
del proyecto viejo con un `project_id` nuevo, Terraform intentaría **migrar/destruir** lo viejo).

```bash
# 1. Crear el proyecto nuevo + billing, y apuntar gcloud
gcloud config set project PROYECTO_NUEVO

# 2. Aislar el state en un workspace propio (el 'default' deja intacto el proyecto viejo)
terraform -chdir=infra/terraform workspace new proyecto-nuevo

# 3. Editar terraform.tfvars → project_id = PROYECTO_NUEVO, kb_bucket_name = PROYECTO_NUEVO-kb
# 4. Desplegar
./deploy.sh
```

`deploy.sh` te protege con **dos guardas**: (1) **aborta** si gcloud y tfvars apuntan a proyectos
distintos; (2) **avisa** si el state ya rastrea recursos de otro proyecto (que migraría/dañaría).

Para volver a inspeccionar el viejo: `terraform -chdir=infra/terraform workspace select default`.

---

## Conceptos que vas a ver (explicados simple)

| Concepto | Qué es (como a un niño) |
|---|---|
| **Secret Manager** | La **caja fuerte** de Google. Guarda valores sensibles (llaves) cifrados; solo la app autorizada los abre. |
| **Secreto** | Una llave/contraseña dentro de la caja fuerte. Aquí: `session-signing-key` (el chat firma sus tokens) y `auth-secret` (el panel protege el login). |
| **Eventarc** | El **mensajero automático**: "se subió un documento al bucket → avísale a kb-sync para que lo sincronice". Como un timbre con sensor. |
| **Quota project** | A **qué proyecto le cuento** el uso de un servicio (no es "dónde trabajo"). Como decir "apúntalo a esta cuenta" en la tienda. Terraform lo manda con `user_project_override`. |
| **Service Account (SA)** | Una "identidad de robot". Cada servicio usa la suya con permisos mínimos, sin contraseñas. |
| **Cloud Run** | Donde corren tus contenedores. Escala a cero (paga por uso). Cada deploy = una "revisión" nueva con cero downtime. |
| **Artifact Registry** | El "almacén" donde subes las imágenes de tus contenedores. |
| **Workload Identity Federation (WIF)** | Deja que GitHub despliegue **sin llaves**: GCP confía en tokens que vienen de tu repo. |
| **Eventarc Service Agent** | Una identidad interna de Google que Eventarc usa para vigilar tu bucket. Necesita su permiso (a veces tarda en propagarse). |

---

## 0. Qué datos necesito de ti (para un proyecto nuevo)

Antes de desplegar, ten listos estos valores (van en `terraform.tfvars`):

| Dato | Ejemplo | De dónde sale |
|---|---|---|
| **project_id** | `telco-rag-prod` | Lo creas tú (paso 1) |
| **Billing account** | `01ABCD-...` | Tu cuenta de facturación (créditos $300) |
| **region** | `us-east1` | Cercano a Ecuador |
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

**Qué debe salir:**
```text
gcloud billing accounts list
  → ACCOUNT_ID            NAME                OPEN
  → 01ABCD-234567-89EFGH  Mi cuenta de cobro  True

gcloud billing projects link ...
  → billingAccountName: billingAccounts/01ABCD-234567-89EFGH
  → billingEnabled: true       ← esto confirma que quedó enlazado

gcloud config set project ...
  → Updated property [core/project].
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
terraform apply      # crea todo (te pide confirmación; escribe: yes)
```

**Qué debe salir en cada uno:**

```text
terraform init
  → Terraform has been successfully initialized!

terraform validate
  → Success! The configuration is valid.

terraform plan        (la ÚLTIMA línea es la importante)
  → Plan: 54 to add, 0 to change, 0 to destroy.

terraform apply       (al final, tras escribir 'yes')
  → Apply complete! Resources: 54 added, 0 changed, 0 destroyed.
  → Outputs:
  →   artifact_registry = "us-east1-docker.pkg.dev/PROYECTO/containers"
  →   data_store_id     = "telco-kb"
  →   chat_bff_url      = "https://chat-bff-xxxx.run.app"
  →   ...
```

> El **primer** apply casi siempre da 1-3 errores de propagación (secretos, Eventarc).
> Es normal — ver [Troubleshooting](#troubleshooting--errores-reales-del-primer-despliegue-y-su-causa).
> Cargas los secretos (paso 5), vuelves a `terraform apply`, y termina en `Apply complete!`.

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

## 5. Cargar los secretos (valores)

### ¿Qué es un secreto y por qué este paso?

Un **secreto** es un valor sensible (una llave) que la app necesita pero que nadie
debe ver. **Secret Manager** es la **caja fuerte** de Google donde se guardan cifrados;
solo la app autorizada los lee.

Terraform crea las **cajas vacías** de los secretos (para no guardar el valor en su
state). Tú les pones el **valor** con estos comandos:

```bash
# session-signing-key: el "sello" con que el chat-bff firma los tokens de sesión
echo -n "$(openssl rand -base64 32)" | gcloud secrets versions add session-signing-key --data-file=-

# auth-secret: protege las sesiones de login del panel de ingesta (Auth.js)
echo -n "$(openssl rand -base64 32)" | gcloud secrets versions add auth-secret --data-file=-
```

**Qué debe salir:**
```text
Created version [1] of the secret [session-signing-key].
Created version [1] of the secret [auth-secret].
```

Verifica que existan (opcional):
```bash
gcloud secrets versions list session-signing-key
```
```text
NAME  STATE    CREATED              DESTROYED
1     enabled  2026-06-18T...       -
```

| Comando (parte) | Qué hace |
|---|---|
| `openssl rand -base64 32` | Genera una llave aleatoria fuerte de 32 bytes |
| `gcloud secrets versions add NOMBRE --data-file=-` | Mete ese valor en la caja fuerte `NOMBRE` |
| `echo -n ... \| ...` | Pasa la llave sin salto de línea final (`-n`) al comando |

| Secreto | Para qué sirve |
|---|---|
| `session-signing-key` | El chat firma con él los tokens del widget → detecta tokens falsos |
| `auth-secret` | El panel protege con él las cookies de "estoy logueado" |

> ⚠️ **Orden:** estos secretos deben tener valor **antes** de que se creen los Cloud
> Run (que los leen). Si el primer `terraform apply` falla con *"Secret ... was not
> found"*, es normal: corre estos 2 comandos y vuelve a hacer `terraform apply`.

---

## 6. Construir y subir las imágenes de los contenedores

Tras `terraform apply` los 3 Cloud Run corren una **imagen placeholder** (`hello` de
Google). Este paso construye tus imágenes reales y las despliega encima. El placeholder
sirvió solo para crear los servicios; a partir de aquí Terraform **ignora** la imagen
(`lifecycle.ignore_changes`), así que actualizar la imagen no pelea con el `apply`.

> ℹ️ **Por qué `--platform=linux/amd64`:** tu Mac (Apple Silicon) construye imágenes
> `arm64` por defecto, pero Cloud Run corre `amd64`. Sin esa bandera, el contenedor
> arranca y muere con `exec format error`.

> ℹ️ **El Dockerfile de la ingesta usa `npm`, no `pnpm`.** Next.js en modo `standalone`
> rastrea las dependencias siguiendo el árbol de `node_modules`; los **symlinks de pnpm**
> rompen ese rastreo y dejan módulos fuera → el contenedor arranca y falla con
> `Cannot find module`. `npm` deja un `node_modules` plano y el `standalone` queda completo.
> (Los Dockerfile de `chat-bff` y `kb-sync` sí usan pnpm: ahí no hay `standalone`.)

### Opción A — Manual (la primera vez, para entender)
```bash
PROJECT=my-gcp-project; REGION=us-east1
AR=$REGION-docker.pkg.dev/$PROJECT/containers
gcloud auth configure-docker $REGION-docker.pkg.dev

# Construir y subir cada imagen (para amd64, que es lo que usa Cloud Run)
docker build --platform=linux/amd64 -t $AR/chat-bff:v1   services/chat-bff   && docker push $AR/chat-bff:v1
docker build --platform=linux/amd64 -t $AR/kb-sync:v1    services/kb-sync    && docker push $AR/kb-sync:v1
docker build --platform=linux/amd64 -t $AR/ingestion:v1  apps/ingestion      && docker push $AR/ingestion:v1

# Desplegar cada imagen a su servicio (el flag mantiene la config que puso Terraform)
gcloud run deploy chat-bff   --image=$AR/chat-bff:v1   --region=$REGION
gcloud run deploy kb-sync    --image=$AR/kb-sync:v1    --region=$REGION
gcloud run deploy ingestion  --image=$AR/ingestion:v1  --region=$REGION
```

**Qué debe salir:**
```text
# docker push
  → v1: digest: sha256:9c1f… size: 1789

# gcloud run deploy
  → Deploying container to Cloud Run service [chat-bff] in project [my-gcp-project]...
  → ✓ Deploying new service... Done.
  → Service [chat-bff] revision [chat-bff-00002-abc] has been deployed
  →   and is serving 100 percent of traffic.
  → Service URL: https://chat-bff-XXXXXXXX.us-east1.run.app
```

> Si el deploy pregunta *"Allow unauthenticated invocations?"* responde según el servicio:
> **chat-bff/ingestion = Yes**, **kb-sync = No** (lo invoca solo Eventarc). De todas formas
> Terraform ya dejó ese IAM puesto, así que normalmente no preguntará.

### 6.1 Crear el usuario admin en producción (una vez)

En local, el contenedor de la ingesta corre el `seed` solo al arrancar. **En producción
NO** (la imagen solo levanta el servidor). Crea el admin tú, apuntando a la Firestore real
con tus credenciales de `gcloud`:

```bash
cd apps/ingestion
GOOGLE_CLOUD_PROJECT=my-gcp-project \
ADMIN_EMAIL=admin@example.com \
ADMIN_PASSWORD='PonUnaClaveFuerteAqui!' \
npx tsx scripts/seed.ts
cd ../..
```

**Qué debe salir:**
```text
[seed] admin creado: admin@example.com
```
Si lo corres otra vez (es idempotente): `[seed] admin ya existe: admin@example.com`.

| Variable | Para qué |
|---|---|
| `GOOGLE_CLOUD_PROJECT` | A qué Firestore conectar (la del proyecto, **no** el emulador) |
| `ADMIN_EMAIL` | Usuario con el que entrarás al panel |
| `ADMIN_PASSWORD` | Su contraseña (se guarda **hasheada** con bcrypt, nunca en claro) |

> Necesitas haber corrido antes `gcloud auth application-default login` para que el script
> tenga credenciales (ADC) hacia tu Firestore.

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

## 10. Borrar todo o cambiar de región (`terraform destroy`)

`terraform destroy` borra **todo lo que Terraform creó**, leyéndolo de su *state* (la
lista de lo desplegado). Útil para empezar de cero o **cambiar de región** (la location
de Firestore y los recursos regionales son inmutables → hay que recrearlos).

```bash
cd infra/terraform
terraform destroy      # te muestra TODO lo que borrará; escribe: yes
```

**Qué debe salir:**
```text
  # google_cloud_run_v2_service.chat_bff will be destroyed
  # google_firestore_database.main will be destroyed
  ... (≈54 recursos)
Plan: 0 to add, 0 to change, 54 to destroy.
  Enter a value: yes
  ...
Destroy complete! Resources: 54 destroyed.
```

> ✅ **Verifica antes de escribir `yes`:** el plan debe listar los recursos en la
> región **vieja** (la que está desplegada). `terraform destroy` borra por el *state*
> (los IDs reales guardados), así que aunque ya cambiaras la región en `terraform.tfvars`,
> borra correctamente lo de la región anterior. Si vieras que intenta **crear** algo, paráralo.

### Importante: el *state* de Terraform NO es la realidad de GCP

El **state** es la lista de recursos que Terraform cree que gestiona (`terraform state list`).
Un `destroy` lo vacía, pero **eso NO garantiza que GCP quedó limpio.** Verifica siempre la
**realidad** con `gcloud` (ground truth), no solo con el state:

```bash
terraform state list                                       # lo que Terraform gestiona
gcloud run services list --region=TU_REGION --project=TU_PROYECTO
gcloud firestore databases list --project=TU_PROYECTO
gcloud storage buckets list --project=TU_PROYECTO
```

Si `terraform state list` sale **vacío** pero `gcloud` aún muestra recursos → son
**huérfanos** (Terraform ya no los gestiona, pero siguen vivos y cobrando/estorbando).

### Por qué un `destroy` puede dejar VIVA la Firestore

`google_firestore_database` tiene una **protección**: por defecto **NO borra la base real**
en un `destroy` (una BD suele tener datos críticos; borrarla por accidente sería grave).
Solo la **saca del state** y **deja la base en GCP** — la "abandona". Para que Terraform sí
la borre hay que ponerle `deletion_policy = "DELETE"` (ya está en `data.tf`).

Si el despliegue original se hizo **antes** de tener esa línea, la BD queda **huérfana** y
**bloquea el siguiente `apply`** con *"(default) already exists"* — y encima en la región
vieja, porque la `location` de Firestore es **inmutable**.

**Borrar una Firestore huérfana a mano** (es el flag `--database`, NO posicional):
```bash
gcloud firestore databases delete --database="(default)" --project=TU_PROYECTO
gcloud firestore databases list --project=TU_PROYECTO        # debe quedar en 0
```

> Con `deletion_policy = "DELETE"` ya puesto, los **próximos** `destroy` sí borran la BD
> solos. Esto solo afecta a despliegues hechos antes del fix.

**Para cambiar de región (ej. `southamerica-west1` → `us-east1`):**
```bash
# 1. Borrar lo desplegado (en la región vieja)
cd infra/terraform && terraform destroy        # yes

# 2. La región ya está en us-east1 en terraform.tfvars (variable `region`)
#    y google_firestore_database tiene deletion_policy=DELETE (permite recrearla).

# 3. Recrear todo en la región nueva
terraform apply                                 # yes

# 4. Re-cargar los 2 secretos (paso 5) — se borran con el destroy
echo -n "$(openssl rand -base64 32)" | gcloud secrets versions add session-signing-key --data-file=-
echo -n "$(openssl rand -base64 32)" | gcloud secrets versions add auth-secret --data-file=-

# 5. Si el apply falla por "Secret ... not found", vuelve a: terraform apply
```

> 💡 Como Firestore es de location inmutable, su recurso trae `deletion_policy = "DELETE"`
> para que el `destroy` pueda borrar la BD `(default)` y el siguiente `apply` la recree
> en la región nueva. Sin eso, el apply chocaría con *"(default) ya existe"*.

> ⚠️ El `destroy` borra **el bucket de conocimiento** (vacío ahora). Si ya hubiera
> documentos publicados, **descárgalos antes** (`gcloud storage cp -r gs://BUCKET ./backup`).

---

## Troubleshooting — errores reales del primer despliegue (y su causa)

Un primer `terraform apply` de algo grande casi siempre necesita **2-3 pasadas** por
temas de propagación. Es normal. Estos son los que vas a ver, ya resueltos en el código:

| Error que ves | Qué significa | Solución |
|---|---|---|
| `quota project ... is not set` (al crear el Data Store) | El provider no mandaba a qué proyecto cobrarle el uso de discoveryengine | Ya resuelto: `user_project_override = true` en `versions.tf`. Asegúrate de correr `gcloud auth application-default set-quota-project TU_PROYECTO` |
| `Secret .../versions/latest was not found` (Cloud Run) | Las cajas de secretos existen pero están **vacías** | Corre los 2 comandos del [paso 5](#5-cargar-los-secretos-valores) y vuelve a `terraform apply` |
| `Permission denied while using the Eventarc Service Agent` | El agente de Eventarc aún no tiene sus permisos (propagación) | Ya se le da el rol explícito en `eventarc.tf`. Si igual falla, espera 2 min y `terraform apply` otra vez |
| `Still creating... [Xm]` en `google_firestore_field` | Configurar un TTL de Firestore es lento (5-10 min) | **No canceles** (Ctrl+C). Espera, es normal |
| `cannot destroy service without setting deletion_protection=false` | Un Cloud Run quedó "roto" (tainted) por el fallo del secreto y hay que recrearlo, pero trae protección contra borrado | Ya resuelto: `deletion_protection = false` en `cloudrun.tf`. Carga los secretos y `terraform apply` |
| `exec format error` (el contenedor arranca y muere) | Construiste la imagen en `arm64` (Mac) pero Cloud Run es `amd64` | Reconstruye con `docker build --platform=linux/amd64 ...` (paso 6) |
| `Cannot find module ...` (solo la ingesta, en runtime) | El `standalone` de Next se construyó con pnpm y sus symlinks dejaron módulos fuera | Ya resuelto: el `Dockerfile` de la ingesta usa `npm`. Reconstruye la imagen |
| `"/app/public": not found` (al construir la ingesta) | El proyecto no tiene carpeta `public/` y el `COPY` la exigía | Ya resuelto: el `Dockerfile` hace `mkdir -p public` antes del `COPY` |
| `Type error: ... params` / `next build` falla (la ingesta) | En Next 15 los `params`/`searchParams` de rutas son `Promise` (async); el `next build` lo valida aunque `next dev` no | Ya resuelto: los handlers hacen `await params`. Si tocas rutas dinámicas, recuérdalo |
| `The user-provided container failed to start and listen on PORT` (Cloud Run, ingesta) | Next standalone bindea a `$HOSTNAME` y la plataforma puede inyectar uno no-bindeable | Ya resuelto: `ENV HOSTNAME=0.0.0.0` en el `Dockerfile` |

**Regla de oro:** si un recurso falla por propagación de permisos, **NO se pierde lo
ya creado**. Solo vuelves a correr `terraform apply` y continúa desde donde quedó.

```bash
terraform apply   # re-aplica: solo crea/arregla lo que faltó, no toca lo demás
```

---

## Notas importantes

- **Yo (la IA) NO toco tu consola de producción.** Todo este flujo lo ejecutas tú.
  Terraform es declarativo: describe el estado deseado y GCP lo crea.
- **El primer apply suele necesitar 2-3 pasadas** (propagación de permisos + secretos).
  Es normal; `terraform apply` es idempotente (re-aplicar no rompe nada).
- Algunos recursos de Vertex AI Search en Terraform son del **provider beta**.
- **IAP** (login en la ingesta) requiere configurar el OAuth consent screen una vez
  en consola; después se referencia en Terraform.
- Para **multi-tenant** o un segundo cliente: copias `terraform.tfvars` con otros
  valores y `terraform apply` en otro proyecto → infraestructura idéntica.
