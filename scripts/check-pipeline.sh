#!/bin/bash
# Verifica cada paso del pipeline para un documento publicado.
# Uso: ./scripts/check-pipeline.sh content/planes-internet/fibra-100.html
# Si no se pasa argumento, pide que ingreses el path.
set -euo pipefail

OBJECT_PATH="${1:-}"
if [ -z "$OBJECT_PATH" ]; then
  echo "Uso: $0 <path-del-objeto-en-gcs>"
  echo "Ej:  $0 content/planes-internet/fibra-100.html"
  exit 1
fi

BUCKET="my-kb-bucket-dev"
PROJECT="my-gcp-project-dev"
DATASTORE="my-kb-datastore_0000000000000"
DOC_ID=$(echo -n "$OBJECT_PATH" | shasum | cut -d' ' -f1)
META_PATH="${OBJECT_PATH%.html}.meta.json"

echo ""
echo "══════════════════════════════════════════════════"
echo "  Pipeline check"
echo "  Documento : $OBJECT_PATH"
echo "  docId     : $DOC_ID"
echo "══════════════════════════════════════════════════"

echo ""
echo "[ 1/5 ] ¿El .html existe en GCS?"
if gcloud storage ls "gs://$BUCKET/$OBJECT_PATH" > /dev/null 2>&1; then
  gcloud storage ls -l "gs://$BUCKET/$OBJECT_PATH"
  echo "  ✅ HTML encontrado"
else
  echo "  ❌ No encontrado en gs://$BUCKET/$OBJECT_PATH"
fi

echo ""
echo "[ 2/5 ] ¿El .meta.json hermano existe?"
if gcloud storage ls "gs://$BUCKET/$META_PATH" > /dev/null 2>&1; then
  echo "  ✅ Meta encontrado — contenido:"
  gcloud storage cat "gs://$BUCKET/$META_PATH" | python3 -m json.tool 2>/dev/null || gcloud storage cat "gs://$BUCKET/$META_PATH"
else
  echo "  ❌ No encontrado en gs://$BUCKET/$META_PATH"
fi

echo ""
echo "[ 3/5 ] ¿El JSONL de import fue generado por kb-sync?"
if gcloud storage ls "gs://$BUCKET/import/$DOC_ID.jsonl" > /dev/null 2>&1; then
  echo "  ✅ JSONL encontrado — contenido:"
  gcloud storage cat "gs://$BUCKET/import/$DOC_ID.jsonl" | python3 -m json.tool 2>/dev/null || gcloud storage cat "gs://$BUCKET/import/$DOC_ID.jsonl"
else
  echo "  ⏳ No encontrado — kb-sync aún no procesó o hubo error"
  echo "     Revisa: docker compose logs kb-sync --tail 20"
fi

echo ""
echo "[ 4/5 ] ¿Está indexado en Vertex AI Search?"
TOKEN=$(gcloud auth print-access-token 2>/dev/null || echo "")
if [ -z "$TOKEN" ]; then
  echo "  ⚠️  No se pudo obtener token de gcloud — corre: gcloud auth login --no-launch-browser"
else
  STATUS=$(curl -s -o /dev/null -w "%{http_code}" \
    -H "Authorization: Bearer $TOKEN" \
    "https://discoveryengine.googleapis.com/v1/projects/$PROJECT/locations/global/collections/default_collection/dataStores/$DATASTORE/branches/default_branch/documents/$DOC_ID")
  if [ "$STATUS" = "200" ]; then
    echo "  ✅ Documento indexado en Vertex (HTTP 200)"
  elif [ "$STATUS" = "404" ]; then
    echo "  ⏳ Aún no indexado (HTTP 404) — espera 2-5 minutos y re-corre este script"
  else
    echo "  ❌ HTTP $STATUS — puede haber un problema de permisos o el ID es incorrecto"
  fi
fi

echo ""
echo "[ 5/5 ] Últimos logs de kb-sync:"
docker compose logs kb-sync --tail 8 2>/dev/null | grep -E "import|purge|skip|failed|gcp|mock" || echo "  (sin logs relevantes recientes)"

echo ""
echo "══════════════════════════════════════════════════"
echo "  Tiempos esperados:"
echo "  Publicar → GCS       < 1 segundo"
echo "  GCS → JSONL          < 5 segundos"
echo "  JSONL → Vertex       1-3 minutos"
echo "  Total chatbot lo ve  2-5 minutos"
echo "══════════════════════════════════════════════════"
echo ""
