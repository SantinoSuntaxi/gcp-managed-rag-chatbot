# ADR-0003 — Sincronización casi-real-time vía Eventarc

- **Status:** Accepted
- **Fecha:** 2026-06-03
- **Contexto:** El cliente edita contenido en la app de ingesta y espera que el
  bot lo refleje "en tiempo real". Vertex AI Search **no** ingiere en streaming
  continuo; se actualiza por importaciones (`documents.import`).

## Decisión

Disparador **Eventarc** sobre el bucket GCS (`object.finalized`,
`object.deleted`) → servicio Cloud Run **`kb-sync`** que llama a la API de Vertex
AI Search para importar/purgar el documento afectado. Se actualiza por documento,
no recargando todo el corpus.

## Por qué

- "Tiempo real" práctico = segundos a pocos minutos tras guardar. Suficiente para
  contenido de productos/procedimientos.
- Import incremental por objeto evita reindexar todo y controla costo.
- Eventarc desacopla la app de ingesta del proceso de indexado (resiliencia).

## Consecuencias

- (+) Frescura sin polling ni recargas completas.
- (+) `kb-sync` escala a 0 y solo corre ante cambios.
- (−) No es streaming verdadero; hay latencia de indexado del lado de Vertex.
- (−) Hay que manejar **idempotencia** (Eventarc puede entregar duplicados) y
  reintentos con backoff. `import.ts` debe ser idempotente por `documentId`.
- Se documenta el "lag" esperado en el README de `kb-sync` y se mide en Looker.

## Notas de implementación

- `documentId` derivado determinísticamente del path en GCS.
- Borrado de objeto → `purgeDocuments` del documento correspondiente.
- Dead-letter topic para eventos que fallan repetidamente.
