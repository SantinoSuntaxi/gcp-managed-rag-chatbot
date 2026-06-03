# ADR-0004 — Patrón Widget + BFF (control de sesiones, abuso y presupuesto)

- **Status:** Accepted
- **Fecha:** 2026-06-03
- **Contexto:** El chat se sirve a usuarios anónimos en la web pública de la
  telco. Las APIs de Conversational Agents **cobran por uso**. Riesgos: bots que
  agoten el presupuesto, fuga de credenciales, abuso, y daño a la página anfitriona.

## Decisión

El widget (navegador) **nunca** habla con GCP directamente. Habla solo con el
**Chat BFF** (Cloud Run), único lugar donde se aplican:

1. **Sesión firmada** (HMAC, corta vida, ligada a `Origin`) emitida por `/session`.
2. **Rate limiting** por sesión e IP (Redis).
3. **Presupuesto / kill-switch:** topes de turnos por sesión y **global diario**;
   al superarse, el BFF rechaza con mensaje amable sin llamar a Dialogflow.
4. **Prompt-guard:** heurísticas anti prompt-injection / jailbreak / contenido abusivo.
5. **Auditoría** por turno a BigQuery.

## Por qué

- Sin credenciales en el cliente → no se pueden robar ni usar fuera del widget.
- El presupuesto se controla **antes** de incurrir en costo (la defensa está del
  lado servidor, no confiando en el cliente).
- Un único cuello de botella para observabilidad y seguridad.

## Consecuencias

- (+) Costo acotado y predecible incluso bajo ataque.
- (+) Aislamiento de credenciales; el widget es desechable y público.
- (−) El BFF es crítico (ver "núcleo crítico" en CLAUDE.md) y debe estar muy testeado.
- (−) Añade un salto de red; se mitiga desplegando el BFF cerca de Ecuador.

## Defensa del widget hacia la página del cliente

- **Shadow DOM** aísla estilos/DOM: el widget no rompe ni es roto por la web anfitriona.
- Snippet de una línea, cargado con `defer`; sin dependencias globales.
- CORS estricto por `WIDGET_ALLOWED_ORIGINS`; CSP recomendada al cliente.
- Sugerir **Subresource Integrity (SRI)** en el snippet para el bundle del widget.
