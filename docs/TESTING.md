# Estrategia de pruebas

Objetivo: que cada lanzamiento se pueda hacer con confianza y sin gastar uso de
APIs GCP (que cobran) en cada PR. Pirámide: muchos unit, algunos integración,
pocos e2e, contrato contra GCP solo en nightly.

## Niveles

| Nivel | Herramienta | Qué prueba | Cuándo corre | Toca GCP real |
|---|---|---|---|---|
| **Unit** | Vitest | Lógica pura: sesión, budget, rate-limit, prompt-guard, chunking/metadata de ingesta | cada commit/PR | ❌ |
| **Integración** | Vitest + Docker | BFF↔Redis, kb-sync↔fake-gcs, mock Dialogflow/Vertex | cada PR | ❌ (emuladores) |
| **E2E** | Playwright | Página de prueba → widget → BFF (mock); flujo de ingesta | cada PR | ❌ |
| **Contrato** | Vitest (tag `@contract`) | BFF↔Dialogflow CX real, kb-sync↔Vertex real en proyecto `dev` | **nightly** + manual | ✅ (proyecto dev) |
| **Carga** | k6 | Rate-limit y budget bajo presión; comportamiento de cortes | antes de release | ❌ (contra mock) / ✅ (staging) |
| **Seguridad** | semgrep, gitleaks, ZAP, suite propia | SAST, secretos, WAF, prompt-injection | PR + pre-release | parcial |

## Por qué los servicios GCP solo en nightly

Conversational Agents y Vertex AI Search **cobran por uso**. Correrlos en cada PR
quemaría presupuesto. Por eso:
- En `local` y en PRs usamos **mocks** detrás de la variable `MODE=local`.
- Los **tests de contrato** (`@contract`) validan que nuestros mocks siguen
  reflejando el comportamiento real de GCP; corren una vez al día contra el
  proyecto `dev` y avisan si la API cambió.

## Pruebas de seguridad del widget y BFF (pentest dirigido)

Suite obligatoria antes de cerrar Fase 4 (T-403):

- **Sesión:** token caducado, manipulado, de otro origen → rechazado.
- **Rate-limit:** ráfaga supera el límite → 429; no llega a Dialogflow.
- **Budget:** simular muchos turnos → kill-switch corta antes de incurrir costo.
- **Prompt-injection:** corpus de payloads (ignore previous instructions, exfil,
  role override) → el bot no se sale del alcance ni revela el system prompt.
- **Widget/host:** el widget no expone globals, no lee cookies de la página, no
  rompe estilos (verificado en Playwright con una página anfitriona de prueba).
- **CORS/Origin:** request desde origen no permitido → bloqueado.

## Comandos

```bash
pnpm test                 # unit + integración (todos los paquetes)
pnpm --filter ./apps/* test:e2e   # Playwright
pnpm test:contract        # solo con credenciales del proyecto dev (no en PR)
k6 run load_tests/chat.js # carga
```

## Cobertura

- Mínimo orientativo 80% en módulos del **núcleo crítico** (ver CLAUDE.md).
- Cada archivo del núcleo crítico tiene su test nombrado (tabla en CLAUDE.md);
  ese test debe seguir verde antes y después de tocar el archivo.

## Datos y entornos de prueba destructivos

- Los tests de integración usan emuladores efímeros (fake-gcs, redis de compose);
  no tocan datos reales.
- Los tests de contrato usan el proyecto `telco-rag-dev`, **nunca** `prod`.
