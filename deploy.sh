#!/usr/bin/env bash
# =============================================================================
# deploy.sh — Despliegue end-to-end del chatbot RAG a un proyecto GCP.
#
# Hace, en orden, TODO lo que va después de tener el proyecto + tfvars listos:
#   1) terraform apply (1ra pasada: crea la infra; los Cloud Run fallan por
#      secretos vacíos — es NORMAL).
#   2) Carga los 2 secretos (valores aleatorios fuertes).
#   3) terraform apply (2da pasada: ahora los Cloud Run sí se crean).
#   4) Build + push + deploy de las 3 imágenes reales (amd64).
#   5) Siembra el usuario admin en Firestore.
# Al final imprime el snippet del widget con la URL nueva del BFF.
#
# USO (desde la raíz del repo, con el proyecto nuevo ya creado):
#   gcloud config set project TU_PROYECTO_NUEVO
#   gcloud auth login && gcloud auth application-default login
#   # editar infra/terraform/terraform.tfvars (project_id, kb_bucket_name, ...)
#   ./deploy.sh
#
# REQUISITOS: gcloud autenticado (login + application-default login), docker
# corriendo, terraform, y deps de la ingesta (el script corre `npm install` si faltan).
#
# NOTA: usa `terraform apply -auto-approve` — pensado para proyectos de PRUEBA.
# Para producción, corre los `terraform apply` a mano y revisa el plan.
# =============================================================================
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TF="$REPO/infra/terraform"
PROJECT="$(gcloud config get-value project 2>/dev/null || true)"

[ -n "$PROJECT" ] || { echo "✗ No hay proyecto activo. Corre: gcloud config set project TU_PROYECTO"; exit 1; }

# Proyecto que TOCARÁ Terraform: viene de tfvars (el provider hace project = var.project_id),
# NO de gcloud. Por eso comparamos ambos abajo.
TFVARS_PROJECT="$(grep -E '^[[:space:]]*project_id[[:space:]]*=' "$TF/terraform.tfvars" 2>/dev/null | sed -E 's/.*=[[:space:]]*"?([^"#]+)"?.*/\1/' | tr -d '[:space:]' || true)"

echo "▶ terraform init (para inspeccionar el state)…"
terraform -chdir="$TF" init -input=false >/dev/null
WORKSPACE="$(terraform -chdir="$TF" workspace show 2>/dev/null || echo '?')"
STATE_COUNT="$(terraform -chdir="$TF" state list 2>/dev/null | wc -l | tr -d ' ')"

echo "================================================================"
echo "  Proyecto (gcloud):  $PROJECT"
echo "  Proyecto (tfvars):  $TFVARS_PROJECT   ← lo que Terraform creará/tocará"
echo "  Workspace/state:    $WORKSPACE  ($STATE_COUNT recursos ya rastreados)"
echo "================================================================"
# GUARDA 1 — gcloud y tfvars deben ser el MISMO proyecto, o tocarías el equivocado.
if [ "$PROJECT" != "$TFVARS_PROJECT" ]; then
  echo "  ✗ ABORTADO: gcloud ('$PROJECT') y tfvars ('$TFVARS_PROJECT') son proyectos DISTINTOS."
  echo "    Alinéalos:  gcloud config set project $TFVARS_PROJECT   (o edita tfvars)."
  exit 1
fi
# GUARDA 2 — si el state ya rastrea recursos de OTRO proyecto, Terraform los migraría
# (destruir/recrear). Para un proyecto NUEVO, aísla el state con un workspace propio.
if [ "$STATE_COUNT" != "0" ]; then
  echo "  ⚠ El state YA rastrea $STATE_COUNT recursos. Si son de OTRO proyecto, Terraform los"
  echo "    MIGRARÁ (destruir/recrear) → dañarías ese proyecto. Para uno NUEVO, aísla el state:"
  echo "       terraform -chdir=infra/terraform workspace new NOMBRE_NUEVO"
  echo "    (si es el MISMO proyecto que ya tenías, ignóralo: es una actualización normal)"
fi
read -rp "  ¿Continuar con '$TFVARS_PROJECT'? [y/N] " ok
[ "$ok" = "y" ] || { echo "Cancelado."; exit 1; }

# --- 1/5 — Infra (1ra pasada; Cloud Run falla por secretos vacíos, es normal) ----
echo "▶ 1/5  terraform apply (1ra pasada)…"
terraform -chdir="$TF" apply -auto-approve \
  || echo "   ↪ (los Cloud Run fallaron por secretos vacíos — esperado; los cargo ahora)"

# --- 2/5 — Secretos (valores) ---------------------------------------------------
echo "▶ 2/5  Cargando secretos (llaves aleatorias fuertes)…"
echo -n "$(openssl rand -base64 32)" | gcloud secrets versions add session-signing-key --data-file=- --project="$PROJECT" >/dev/null
echo -n "$(openssl rand -base64 32)" | gcloud secrets versions add auth-secret        --data-file=- --project="$PROJECT" >/dev/null
echo "   ✓ session-signing-key y auth-secret"

# --- 3/5 — Infra (2da pasada; ahora los Cloud Run sí) ---------------------------
echo "▶ 3/5  terraform apply (2da pasada; Cloud Run con secretos)…"
terraform -chdir="$TF" apply -auto-approve

# --- 4/5 — Imágenes reales (amd64 = lo que corre Cloud Run) ---------------------
AR="$(terraform -chdir="$TF" output -raw artifact_registry)"   # us-east1-docker.pkg.dev/PROY/containers
REGION="${AR%%-docker.pkg.dev*}"                               # us-east1
echo "▶ 4/5  Build + push + deploy de las 3 imágenes (la ingesta tarda unos min)…"
gcloud auth configure-docker "$REGION-docker.pkg.dev" --quiet
for entry in "chat-bff:services/chat-bff" "kb-sync:services/kb-sync" "ingestion:apps/ingestion"; do
  name="${entry%%:*}"; path="${entry##*:}"
  echo "   • $name"
  docker build --platform=linux/amd64 -t "$AR/$name:v1" "$REPO/$path"
  docker push "$AR/$name:v1" >/dev/null
  gcloud run deploy "$name" --image="$AR/$name:v1" --region="$REGION" --project="$PROJECT" --quiet >/dev/null
done
echo "   ✓ chat-bff, kb-sync, ingestion desplegados"

# --- 5/5 — Admin (prod no auto-siembra) ----------------------------------------
echo "▶ 5/5  Sembrando el admin en Firestore…"
[ -d "$REPO/apps/ingestion/node_modules" ] || ( cd "$REPO/apps/ingestion" && npm install >/dev/null )
read -rp  "   Email del admin: " ADMIN_EMAIL
read -rsp "   Contraseña del admin (no se muestra): " ADMIN_PASSWORD; echo
( cd "$REPO/apps/ingestion" && GOOGLE_CLOUD_PROJECT="$PROJECT" ADMIN_EMAIL="$ADMIN_EMAIL" ADMIN_PASSWORD="$ADMIN_PASSWORD" npx tsx scripts/seed.ts )

# --- Cierre: lo único que queda es el widget + 1 documento ---------------------
BFF_URL="$(terraform -chdir="$TF" output -raw chat_bff_url)"
ING_URL="$(terraform -chdir="$TF" output -raw ingestion_url)"
cat <<EOF

================================================================
  ✅ DESPLEGADO. Falta solo el widget y publicar contenido:
================================================================
  1) Sube apps/widget/src/widget.js a tu página y pega antes de </body>:

       <script src="/widget.js" data-bff="$BFF_URL" defer></script>

     (y asegúrate que widget_allowed_origins en tfvars incluya tu dominio)

  2) Entra al panel y publica un documento:  $ING_URL
  3) Pregúntale al bot — debe GENERAR la respuesta.
     (la 1ra vez espera ~5 min: el add-on de LLM tarda en propagar)
================================================================
EOF
