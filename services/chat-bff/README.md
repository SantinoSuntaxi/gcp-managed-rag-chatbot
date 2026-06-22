# chat-bff

Backend-for-Frontend del widget (Hono + TypeScript, Cloud Run). Único punto que
habla con Conversational Agents. Aplica sesión, rate-limit, presupuesto y
prompt-guard **antes** de incurrir en costo. Ver [ADR-0004](../../docs/adr/0004-widget-bff-pattern.md).

## Endpoints

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/healthz` | Liveness. |
| POST | `/session` | Emite token de sesión firmado (valida `Origin`). |
| POST | `/chat` | Turno de chat. Body `{ message, token }`. Responde **SSE**. |

## Pipeline de defensa en `/chat`

`origin → schema (zod) → sesión → rate-limit (ip + sid) → prompt-guard → budget → agente (SSE)`

Cada paso puede cortar el turno; solo el último incurre en costo de GCP.

## Módulos (núcleo crítico)

- `session.ts` — HMAC firmado (stateless), TTL, ligado a origen.
- `ratelimit.ts` — ventana fija 60s con contadores en **Firestore** (ADR-0009, sin Redis).
- `budget.ts` — kill-switch por sesión + global diario, contadores en **Firestore**.
- `promptGuard.ts` — heurísticas anti prompt-injection.
- `dialogflow.ts` — cliente conmutable mock/real (`APP_MODE`).

## Local

```bash
pnpm install
APP_MODE=local SESSION_SIGNING_KEY=dev-key-aaaaaaaaaaaa pnpm dev
pnpm test
```
