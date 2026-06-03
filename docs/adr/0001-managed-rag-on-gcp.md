# ADR-0001 — RAG gestionado en GCP (vs self-hosted)

- **Status:** Accepted
- **Fecha:** 2026-06-03
- **Contexto:** Proyecto de implementación para una telco grande; el integrador
  cobra ~50k y la entrega la hace una sola persona. Hay otro producto propio
  (`chatbot-widget`) que sí es RAG self-hosted (Qdrant + FastAPI + DeepSeek).

## Decisión

Para **este** proyecto usamos RAG **gestionado** en GCP: Vertex AI Search como
índice/retriever y Conversational Agents (Dialogflow CX) como generador. No se
construye ni opera vector DB, embeddings ni orquestación propia.

## Por qué

- **Una sola persona** debe entregar y mantener: minimizar superficie operativa.
- El cliente es **una empresa grande** que valora SLA y soporte de GCP.
- Vertex AI Search resuelve chunking, embeddings, búsqueda híbrida, ranking y
  citaciones "out of the box". Replicarlo bien (como en `chatbot-widget`) cuesta
  meses y operación continua.
- GCP ya está en el alcance (la telco vende nube pública sobre GCP).

## Consecuencias

- (+) Time-to-market y menos código crítico que mantener.
- (+) Escalado y disponibilidad gestionados.
- (−) Menos control fino sobre retrieval/prompting que el motor propio.
- (−) Costo por uso → obliga a controles de presupuesto estrictos (ADR-0004).
- (−) Lock-in parcial a GCP; se acepta por el contexto del cliente.

## Alternativas descartadas

- **Reusar el motor self-hosted de `chatbot-widget`:** más control pero mucha más
  operación y riesgo para una entrega individual. Se descarta para este cliente.
- **Vertex AI Search directo sin Conversational Agents:** ver ADR-0002.
