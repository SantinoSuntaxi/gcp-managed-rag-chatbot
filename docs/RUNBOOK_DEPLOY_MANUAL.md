# Runbook — Desplegar el chatbot RAG a un proyecto GCP (molde reutilizable)

> Este es un **molde**. Para **cada** proyecto nuevo: una **carpeta vacía** + un **clon** del repo +
> un **proyecto GCP nuevo** + estos pasos, a mano. Es repetible tantas veces como quieras y cada
> deploy queda **aislado** (su propio state local). No depende de ningún script.

## ⚠️ Reglas de oro (para no romper nada)

1. **Una carpeta-copia VACÍA por proyecto.** Clonas el repo en una carpeta nueva → el state de
   Terraform es **local a esa carpeta** → cada deploy queda aislado del resto.
2. **NUNCA despliegues en un proyecto que ya funciona** (p. ej. `my-gcp-project`) ni en la carpeta
   original: re-aplicar ahí recrearía `telco-kb` (es inmutable) y rompería ese bot.
3. **No actives el backend GCS** (déjalo comentado en `infra/terraform/versions.tf`): así el state es
   local por carpeta y los proyectos **no comparten estado**.
4. **No borres la carpeta** mientras el proyecto esté vivo (perderías el state → recursos huérfanos).

## Requisitos (una sola vez en tu máquina)

- `gcloud`, `terraform`, `docker`, `node` instalados.
- Autenticado: `gcloud auth login` y `gcloud auth application-default login`.

---

## Pasos

### 0. Crear el proyecto GCP nuevo + billing
En la consola o con gcloud: crea el proyecto y **enlaza la cuenta de facturación**.

### 1. Clonar el repo en una carpeta VACÍA
```bash
cd ~/donde/quieras
git clone https://github.com/DakyLabs/gcp-chat-rag-stream-data.git mi-proyecto-nuevo
cd mi-proyecto-nuevo
```

### 2. Apuntar al proyecto (solo en ESTA terminal, sin pisar otras)
```bash
export CLOUDSDK_CORE_PROJECT="TU_PROYECTO_NUEVO"   # afecta SOLO esta terminal
gcloud config get-value project                     # confirma: TU_PROYECTO_NUEVO
```
> Usar el env var (en vez de `gcloud config set project`, que es global) evita pisar otras
> terminales. Ver "Varios proyectos a la vez" al final.

### 3. Variables — crea `infra/terraform/terraform.tfvars`
```hcl
project_id     = "TU_PROYECTO_NUEVO"
region         = "us-east1"
kb_bucket_name = "TU_PROYECTO_NUEVO-kb"      # único GLOBAL en todo GCP
admin_email    = "admin@example.com"
deploy_edge    = false
company_public_ips     = ["127.0.0.1/32"]
widget_allowed_origins = "https://dakylabs.com"
chat_domain            = ""
ingesta_domain         = ""
github_repo            = "DakyLabs/gcp-chat-rag-stream-data"
```

### 4. Init
```bash
terraform -chdir=infra/terraform init
```

### 5. Primer apply (los Cloud Run fallan → NORMAL)
```bash
terraform -chdir=infra/terraform apply      # escribe: yes
```
⚠️ Al final dará **error en los 3 Cloud Run** (secretos vacíos) → **es esperado**. Sigue al paso 6.

### 6. Cargar los 2 secretos
```bash
echo -n "$(openssl rand -base64 32)" | gcloud secrets versions add session-signing-key --data-file=-
echo -n "$(openssl rand -base64 32)" | gcloud secrets versions add auth-secret --data-file=-
```

### 7. Segundo apply (ahora sí completa)
```bash
terraform -chdir=infra/terraform apply      # yes
```

### 8. Construir y subir las 3 imágenes
```bash
AR=$(terraform -chdir=infra/terraform output -raw artifact_registry)
gcloud auth configure-docker us-east1-docker.pkg.dev --quiet

docker build --platform=linux/amd64 -t $AR/chat-bff:v1 services/chat-bff && docker push $AR/chat-bff:v1
gcloud run deploy chat-bff  --image=$AR/chat-bff:v1  --region=us-east1

docker build --platform=linux/amd64 -t $AR/kb-sync:v1 services/kb-sync && docker push $AR/kb-sync:v1
gcloud run deploy kb-sync   --image=$AR/kb-sync:v1   --region=us-east1

docker build --platform=linux/amd64 -t $AR/ingestion:v1 apps/ingestion && docker push $AR/ingestion:v1
gcloud run deploy ingestion --image=$AR/ingestion:v1 --region=us-east1
```

### 9. Crear el admin
```bash
cd apps/ingestion && npm install
GOOGLE_CLOUD_PROJECT="$CLOUDSDK_CORE_PROJECT" ADMIN_EMAIL=admin@example.com ADMIN_PASSWORD='TU_PASS' npx tsx scripts/seed.ts
cd ../..
```

### 10. URLs + verificar
```bash
terraform -chdir=infra/terraform output
```
Abre la URL de ingesta → publica 1 documento → pregúntale al chat.
(La 1ª vez espera ~5 min: el add-on de LLM tarda en propagar.)

---

## Varios proyectos a la vez (sin pisarte)

`gcloud config set project X` es **global**: cambia el proyecto en **todas** las terminales. Para
tener cada terminal en un proyecto distinto, usa el **env var por terminal**:

```bash
# Terminal A (carpeta del proyecto A):
export CLOUDSDK_CORE_PROJECT="proyecto-a"

# Terminal B (carpeta del proyecto B):
export CLOUDSDK_CORE_PROJECT="proyecto-b"
```

Cada terminal queda fija en su proyecto y **no se pisan**. Es **seguro**: la identidad/credencial es
la misma tuya, solo cambia el proyecto **destino** (no hay mezcla de credenciales). Terraform además
usa `project_id` del `tfvars`, así que ya está aislado por carpeta — el env var es para los comandos
`gcloud`/`docker`.
```
