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

## Qué hace el script `check-pipeline.sh` (explicación)

Este script (`scripts/check-pipeline.sh`) responde una sola pregunta:

> "Publiqué/edité un documento. ¿Llegó hasta el final del pipeline y el chatbot ya lo puede usar?"

En vez de correr 5 comandos a mano, el script los corre por ti y te dice ✅ o ⏳/❌
en cada paso. Le pasas el path del documento en el bucket:

```bash
./scripts/check-pipeline.sh content/planes-internet/fibra-100.html
```

### Lo primero que calcula: el docId

```bash
DOC_ID=$(echo -n "$OBJECT_PATH" | shasum | cut -d' ' -f1)
```

El `docId` es el **SHA1 del path del archivo**. Es la misma fórmula que usa kb-sync
(`documentIdFor` en `services/kb-sync/src/import.ts`). Por eso es **determinista**:
el mismo archivo siempre produce el mismo id, y así el script puede buscar ese
documento exacto en Vertex sin adivinar. Ese id es también el nombre del JSONL
de import y el id del documento dentro del Data Store.

### Los 5 pasos que comprueba

| Paso | Qué comprueba | Comando que usa | Qué significa |
|---|---|---|---|
| **1. ¿HTML en GCS?** | Que el archivo `.html` llegó al bucket | `gcloud storage ls` | Confirma que la app de ingesta subió el contenido. Si falla → el problema está en la app/permisos de GCS. |
| **2. ¿meta.json?** | Que el sidecar de metadata existe y muestra su contenido | `gcloud storage cat` | Confirma que la metadata (precio, vigencia, categoría) se guardó. kb-sync la necesita para construir el JSONL. |
| **3. ¿JSONL generado?** | Que kb-sync creó `import/<docId>.jsonl` y muestra qué le envió a Vertex | `gcloud storage cat` | Confirma que kb-sync **procesó** el evento. Si falla → kb-sync no se disparó o dio error (revisar sus logs). |
| **4. ¿Indexado en Vertex?** | Que el documento existe en el Data Store | `curl` GET a la API de Discovery Engine | Es el paso definitivo: si da **HTTP 200**, el chatbot ya puede citar el documento. **404** = aún indexando (esperar 2-5 min). |
| **5. Logs de kb-sync** | Las últimas líneas relevantes del servicio | `docker compose logs kb-sync` | Muestra `[vertex] importado ...` si funcionó, o el error si falló. Útil para diagnosticar el paso 3/4. |

### Cómo interpretar el resultado

```
[ 1/5 ] ✅  → el contenido llegó al bucket
[ 2/5 ] ✅  → la metadata está bien guardada
[ 3/5 ] ✅  → kb-sync hizo su trabajo (construyó el JSONL)
[ 4/5 ] ✅  → Vertex lo indexó → EL CHATBOT YA LO VE
[ 5/5 ]     → confirmación en los logs
```

- **Todo ✅** → el documento está listo de punta a punta.
- **1-3 ✅ pero 4 en ⏳ (404)** → todo bien, Vertex aún está indexando. Espera 2-5
  minutos y vuelve a correr el script. Es lo más común justo después de publicar.
- **3 en ❌** → kb-sync no procesó. Causas: kb-sync en modo `local` (no `gcp`),
  falta de permisos, o error al leer el meta. Revisar `docker compose logs kb-sync`.
- **4 en HTTP distinto de 200/404** → problema de permisos (el SA no tiene
  `discoveryengine.editor`) o el `DATASTORE_ID` es incorrecto.

### Por qué es útil

El pipeline tiene 4 saltos (app → GCS → kb-sync → Vertex). Si el chatbot no
responde con un documento nuevo, este script te dice **exactamente en qué salto
se quedó**, en vez de adivinar. Es la herramienta de diagnóstico principal del
pipeline de ingesta.

---

## Código del script

El script vive en `scripts/check-pipeline.sh`. Referencia de su contenido:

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
