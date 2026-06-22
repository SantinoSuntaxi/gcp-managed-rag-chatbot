# ADR-0010 — Analítica del chat: streaming insert a BigQuery por turno, sin PII

**Estado:** Propuesto (2026-06-21). Implementación pendiente de revisión (toca el núcleo `budget.ts`
y la infra Terraform → requiere `plan` revisado por el usuario antes de aplicar).

## Contexto

El admin de ingesta ya muestra **métricas operativas** desde Firestore sin costo ni infra nueva:
documentos/publicaciones, usuarios, logins, y **turnos de chat del día** (leyendo el contador
`budget_global/{YYYY-MM-DD}` que escribe el chat-bff — implementado en Fase D, `lib/metrics.ts`).

Pero la **analítica pesada** —qué preguntan los usuarios, tendencias, tasa de no-match, abuso,
latencia— NO cabe en Firestore: no hace agregaciones de texto ni series temporales baratas, y no
se conecta nativo a Looker. El `ARCHITECTURE.md` (§4.4) ya prevé un dataset `chat_analytics` en
BigQuery (creado en `infra/terraform/data.tf`), y el chat-bff tiene el TODO **T-501** ("auditar
cada turno a BigQuery, sin PII") sin implementar.

## Decisión

Emitir **un registro por turno** a BigQuery desde el chat-bff (streaming insert / `insertAll`),
tabla nueva `chat_analytics.chat_turns` particionada por día. Looker/Looker Studio consulta BQ.

- El insert se hace **después** de cerrar el stream SSE (fuera del camino de latencia) y es
  **fire-and-forget con try/catch**: jamás rompe el turno (misma filosofía que `recordAudit`).
- **No-op en local** (`APP_MODE !== "gcp"`), como el cliente Dialogflow mock.
- Métricas operativas siguen en **Firestore** (este ADR no las mueve a BQ). Separación explícita:
  operativo = Firestore (barato, inmediato); analítico = BigQuery (agregaciones, Looker).

## Contrato de la tabla `chat_analytics.chat_turns` — SIN PII (invariante de seguridad)

Solo **longitudes y metadatos**, JAMÁS el texto del usuario/respuesta, sid en claro, IP o email.

| Columna | Tipo | Nota |
|---|---|---|
| `ts` | TIMESTAMP | inicio del turno; columna de **partición por DAY** |
| `day` | DATE | = dayKey |
| `sid_hash` | STRING | **HMAC-SHA256** del `session.sid` (nunca el sid en claro) → cuenta sesiones únicas sin reidentificar |
| `origin` | STRING | origen permitido del widget (ya validado, no es PII) |
| `lang` | STRING | `DIALOGFLOW_LANGUAGE_CODE` |
| `msg_len` | INT64 | longitud del mensaje (NUNCA el texto) |
| `matched` | BOOL | `true` si hubo respuesta grounded; `false` si cayó al fallback |
| `reply_len` | INT64 | longitud de la respuesta |
| `citation_count` | INT64 | nº de fuentes citadas del Data Store |
| `latency_ms` | INT64 | tiempo total del turno |
| `blocked` | STRING NULL | `rate_limited` / `budget_exceeded` / `prompt_injection` / null (mide abuso/costo) |
| `bff_version` | STRING | SHA/versión de imagen para correlacionar regresiones |

**Prohibido en la tabla:** texto del usuario, texto de respuesta, sid en claro, IP, email, tokens.
(El prompt del usuario podría traer cédula/teléfono → solo se loguea su LONGITUD.)

## Implementación propuesta (pendiente de revisión)

1. `services/chat-bff/src/analytics.ts` (nuevo): tipo `TurnLog` + `logTurn(row)` con `insertAll`;
   no-op en local; fire-and-forget. Cliente BigQuery aislado para poder mockearlo en tests.
2. `services/chat-bff/src/index.ts`: construir la fila tras el stream y en los early-returns
   (rate-limit/budget/promptGuard con `blocked`). Incrementar un contador agregado
   `sessions_global/{dayKey}` en `/session` (para "sesiones de chat hoy" en el admin).
3. `services/chat-bff/src/budget.ts` (**NÚCLEO CRÍTICO**): exponer el helper `bump()` para
   reutilizarlo en el contador de sesiones — **sin alterar `consumeTurn`**. Correr
   `vitest run budget` ANTES y DESPUÉS.
4. `infra/terraform/data.tf`: `google_bigquery_table chat_turns` (schema de arriba, partición por
   `ts`, expiración ~400 días). `iam.tf`: `roles/bigquery.dataEditor` a la SA del chat-bff.
   → **Requiere `terraform plan` revisado + apply por el usuario (no aplicar automáticamente).**
5. Deps: `@google-cloud/bigquery` en chat-bff. Tests: `analytics.test.ts` (no-op local; la fila NO
   contiene message/text/sid/ip), `sessions-counter.test.ts`.

## Consecuencias

- Tableros ricos en Looker sin recargar Firestore; coste BQ ~centavos a 50k inserts/mes.
- Riesgo principal = PII: mitigado por el contrato (solo longitudes) + un test que verifica que la
  fila no contiene campos de texto/sid/ip.
- Contención: `sessions_global` añade otro doc global de alta escritura (como `budget_global`);
  a este volumen sigue holgado (ADR-0009). Si se superara ~1/seg, sharded counter.

Relacionado: ADR-0009 (Firestore para contadores), ARCHITECTURE.md §4.4, `docs/REFERENCIA_TECNICA.md` §10.
