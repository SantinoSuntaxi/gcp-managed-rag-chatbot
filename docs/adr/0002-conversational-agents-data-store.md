# ADR-0002 — Conversational Agents (Dialogflow CX) + Data Store

- **Status:** Accepted
- **Fecha:** 2026-06-03
- **Contexto:** Necesitamos generación de respuestas con grounding sobre el
  contenido de la telco, con citaciones y manejo de conversación multi-turno.

## Decisión

Usar **Conversational Agents (Dialogflow CX)** con un **Data Store handler**
apuntando a un **Data Store de Vertex AI Search** (unstructured) alimentado
desde GCS. El BFF llama a `streamingDetectIntent`.

## Por qué

- Conversational Agents da gestión de sesión/turnos, fallback, y respuestas
  generativas grounded con **citaciones** sin escribir orquestación propia.
- El Data Store handler conecta directamente con Vertex AI Search; el contenido
  de la app de ingesta queda disponible al bot al sincronizarse.
- Soporta español y configuración de "no responder fuera del corpus" (reduce
  alucinaciones y respuestas fuera de alcance → menos riesgo reputacional).

## Consecuencias

- (+) Menos código de orquestación; citaciones nativas.
- (+) Multi-turno, contexto y barreras de seguridad de contenido gestionadas.
- (−) El tuning de prompting/grounding es vía consola/API de CX, no código libre.
- (−) Cobro por sesión/request → el BFF debe imponer presupuesto (ADR-0004).
- El cliente Dialogflow se aísla detrás de `MODE` (local mock / real) para poder
  desarrollar y testear sin costo ni dependencia de red.

## Alternativas descartadas

- **Vertex AI Search directo + prompt propio en Cloud Run:** más control, pero
  reintroduce orquestación, manejo de sesión y citaciones manuales. Se reserva
  como salida de emergencia si CX limita algo crítico.
