# kb-sync

Servicio Cloud Run disparado por **Eventarc** cuando cambia un objeto en el
bucket de conocimiento. Importa/purga el documento en el **Data Store de Vertex
AI Search** → frescura casi-real-time. Ver [ADR-0003](../../docs/adr/0003-near-realtime-sync-eventarc.md).

## Contrato

- Recibe CloudEvents de `google.cloud.storage.object.v1.finalized|deleted`.
- Solo procesa objetos bajo `INGESTION_GCS_PREFIX` (default `content/`).
- `documentId` determinista por path → **idempotente** ante entregas duplicadas.
- 5xx ante fallo → Eventarc reintenta (backoff); tras N fallos → dead-letter topic.

## Módulos

- `import.ts` — lógica pura: id determinista + decidir import vs purge (testeado).
- `index.ts` — adaptador HTTP/CloudEvents + importador conmutable (`MODE`).

## Local

```bash
pnpm install && pnpm test
APP_MODE=local pnpm dev   # POST CloudEvent simulado a localhost:8080/
```
