# Comandos GCP — Verificación y pruebas del pipeline

> Comandos para verificar cada paso del pipeline en tiempo real.
> Úsalos para confirmar que un documento editado se re-indexó correctamente.
> Proyecto: my-gcp-project-dev | Bucket: my-kb-bucket-dev

---

## Flujo de prueba de re-indexado (lo que debes hacer hoy)

```
1. Edita un documento en http://localhost:3002
2. Cambia algo visible (ej. el precio o el título)
3. Clic en "Publicar en bucket"
4. Corre los comandos de esta guía en orden para verificar cada paso
```

---

## Paso 1 — Verificar que el archivo se actualizó en GCS

### Listar todos los archivos del bucket con fecha de modificación
```bash
gcloud storage ls -l gs://my-kb-bucket-dev/content/ --recursive
```

Qué buscas: la fecha de modificación del archivo que editaste debe ser reciente.

```
    12345  2026-06-03T20:30:00Z  gs://my-kb-bucket-dev/content/planes-internet/fibra-100.html
    890    2026-06-03T20:30:00Z  gs://my-kb-bucket-dev/content/planes-internet/fibra-100.meta.json
```

### Leer el contenido del meta.json para confirmar que tiene el cambio
```bash
gcloud storage cat gs://my-kb-bucket-dev/content/planes-internet/fibra-100.meta.json
```

Debes ver el JSON con los datos actualizados (precio, vigencia, etc.).

### Leer el HTML para confirmar el contenido
```bash
gcloud storage cat gs://my-kb-bucket-dev/content/planes-internet/fibra-100.html
```

---

## Paso 2 — Verificar que kb-sync generó el JSONL

### Listar los JSONL de import
```bash
gcloud storage ls -l gs://my-kb-bucket-dev/import/
```

Qué buscas: debe haber un `.jsonl` con timestamp reciente.

### Leer el JSONL para ver la metadata que se envió a Vertex
```bash
# Reemplaza <docId> con el hash SHA1 del archivo (lo ves en los logs de kb-sync)
gcloud storage cat gs://my-kb-bucket-dev/import/<docId>.jsonl
```

El JSONL correcto tiene este formato:
```json
{"id":"<sha1>","structData":{"title":"...","price":35,"valid_until":"2026-12-31",...},"content":{"mimeType":"text/html","uri":"gs://my-kb-bucket-dev/content/..."}}
```

---

## Paso 3 — Verificar los logs de kb-sync

```bash
# Ver los últimos 20 logs
docker compose logs kb-sync --tail 20

# Seguir los logs en tiempo real (Ctrl+C para salir)
docker compose logs kb-sync -f
```

**Qué debes ver cuando funciona:**
```
[vertex] importado c9bc3ace1eb7846ef03040da1792b424ac160ce5 (con metadata)
```

**Qué indica un problema:**
```
[kb-sync] sync failed ...   → error al importar
[mock] import ...           → kb-sync está en modo local, no gcp
```

---

## Paso 4 — Verificar documentos en el Data Store de Vertex

### Listar documentos indexados (vía REST API con tu token de gcloud)
```bash
curl -s -H "Authorization: Bearer $(gcloud auth print-access-token)" \
  "https://discoveryengine.googleapis.com/v1/projects/my-gcp-project-dev/locations/global/collections/default_collection/dataStores/my-kb-datastore_0000000000000/branches/default_branch/documents" \
  | python3 -m json.tool | grep -E '"name"|"id"'
```

Qué buscas: el documento con el ID (SHA1) del que publicaste.

### Ver un documento específico en Vertex
```bash
# Reemplaza <docId> con el SHA1 del documento
curl -s -H "Authorization: Bearer $(gcloud auth print-access-token)" \
  "https://discoveryengine.googleapis.com/v1/projects/my-gcp-project-dev/locations/global/collections/default_collection/dataStores/my-kb-datastore_0000000000000/branches/default_branch/documents/<docId>" \
  | python3 -m json.tool
```

---

## Paso 5 — Probar búsqueda en el Data Store

Este es el comando más importante: simula lo que hace el chatbot cuando alguien pregunta.

```bash
curl -s -X POST \
  -H "Authorization: Bearer $(gcloud auth print-access-token)" \
  -H "Content-Type: application/json" \
  "https://discoveryengine.googleapis.com/v1/projects/my-gcp-project-dev/locations/global/collections/default_collection/dataStores/my-kb-datastore_0000000000000/servingConfigs/default_config:search" \
  -d '{
    "query": "cuánto cuesta el plan de fibra",
    "pageSize": 3
  }' | python3 -m json.tool
```

**Qué debes ver:**
- `results` con los documentos más relevantes
- `document.derivedStructData` con el contenido del chunk
- `document.id` con el SHA1 del documento indexado

Si el resultado está vacío o no encuentra nada, el documento aún no terminó de indexarse (espera 2-5 minutos y reintenta).

---

## Comandos de diagnóstico rápido

### Ver estado de todos los servicios Docker
```bash
docker compose ps
```

### Verificar que kb-sync está en modo GCP (no local)
```bash
curl http://localhost:8081/healthz
# debe decir: {"ok":true,"mode":"gcp"}
```

### Simular manualmente el evento de Eventarc (forzar re-index sin publicar desde la app)
```bash
# Útil para re-indexar un documento que ya está en GCS
curl -s -X POST http://localhost:8081/ \
  -H "Content-Type: application/json" \
  -H "ce-type: google.cloud.storage.object.v1.finalized" \
  -d '{
    "bucket": "my-kb-bucket-dev",
    "name": "content/planes-internet/plan-fibra-enero-2026.html"
  }'

# Respuesta esperada:
# {"ok":true,"action":"imported","docId":"<sha1>"}
```

### Calcular el SHA1 de un archivo (para saber su docId en Vertex)
```bash
echo -n "content/planes-internet/fibra-100.html" | shasum
# c9bc3ace1eb7846ef03040da1792b424ac160ce5  -
```

---

## Token de acceso GCP (para los comandos de API REST)

Muchos comandos de Vertex usan `$(gcloud auth print-access-token)`. Si expira (dura 1 hora), refresca con:

```bash
gcloud auth login --no-launch-browser
```

O si ya estás logueado, el token se renueva solo al llamar `gcloud auth print-access-token`.

---

## Script todo-en-uno: verificar el pipeline de un documento

Guarda esto como `scripts/check-pipeline.sh` y úsalo después de publicar:

```bash
#!/bin/bash
# Uso: ./scripts/check-pipeline.sh content/planes-internet/fibra-100.html

set -euo pipefail

OBJECT_PATH="${1:-content/planes-internet/fibra-100.html}"
BUCKET="my-kb-bucket-dev"
PROJECT="my-gcp-project-dev"
DATASTORE="my-kb-datastore_0000000000000"
DOC_ID=$(echo -n "$OBJECT_PATH" | shasum | cut -d' ' -f1)

echo "══════════════════════════════════════════"
echo "  Pipeline check: $OBJECT_PATH"
echo "  docId: $DOC_ID"
echo "══════════════════════════════════════════"

echo ""
echo "1. ¿Existe en GCS?"
gcloud storage ls -l "gs://$BUCKET/$OBJECT_PATH" 2>/dev/null && echo "✅ Sí" || echo "❌ No encontrado"

echo ""
echo "2. ¿El meta.json existe?"
gcloud storage ls -l "gs://$BUCKET/${OBJECT_PATH%.html}.meta.json" 2>/dev/null && echo "✅ Sí" || echo "❌ No encontrado"

echo ""
echo "3. ¿El JSONL de import existe?"
gcloud storage ls -l "gs://$BUCKET/import/$DOC_ID.jsonl" 2>/dev/null && echo "✅ Sí" || echo "❌ No (kb-sync aún no procesó o hubo error)"

echo ""
echo "4. ¿Está indexado en Vertex?"
TOKEN=$(gcloud auth print-access-token 2>/dev/null)
STATUS=$(curl -s -o /dev/null -w "%{http_code}" \
  -H "Authorization: Bearer $TOKEN" \
  "https://discoveryengine.googleapis.com/v1/projects/$PROJECT/locations/global/collections/default_collection/dataStores/$DATASTORE/branches/default_branch/documents/$DOC_ID")

if [ "$STATUS" = "200" ]; then
  echo "✅ Indexado en Vertex"
else
  echo "⏳ HTTP $STATUS — puede que aún esté procesando (espera 2-5 min)"
fi

echo ""
echo "5. Logs recientes de kb-sync:"
docker compose logs kb-sync --tail 5 2>/dev/null | grep -E "import|purge|skip|failed" || echo "(sin logs recientes relevantes)"

echo ""
echo "══════════════════════════════════════════"
```

### Usar el script:
```bash
chmod +x scripts/check-pipeline.sh

# Después de publicar un documento:
./scripts/check-pipeline.sh content/planes-internet/fibra-100.html

# O con cualquier otro documento:
./scripts/check-pipeline.sh content/promociones/promo-julio.html
```

---

## Resumen: tiempos esperados

| Paso | Tiempo |
|---|---|
| Publicar → archivo en GCS | Instantáneo (< 1 seg) |
| GCS → kb-sync ping → JSONL | < 5 segundos |
| JSONL → Vertex importa | 1-3 minutos (un solo doc) |
| Vertex indexa → disponible en búsqueda | 1-3 minutos adicionales |
| **Total hasta que el chatbot lo ve** | **2-5 minutos** |
