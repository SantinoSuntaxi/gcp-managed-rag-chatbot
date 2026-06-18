# ADR-0009 — Firestore para contadores (rate-limit/budget) en vez de Memorystore

- **Status:** Accepted
- **Fecha:** 2026-06-04
- **Supersede:** el uso de Redis del [ADR-0004](0004-widget-bff-pattern.md) para los
  contadores del BFF. El patrón Widget+BFF y los controles se mantienen.

## Contexto

El `chat-bff` usaba Redis (Memorystore en GCP) para 3 contadores: rate-limit por IP,
rate-limit por sesión, y presupuesto (por sesión + global diario). Memorystore es
**always-on** y cuesta **$35-100/mes** aunque el tráfico sea bajo. El proyecto tiene
**presupuesto ajustado** y un volumen objetivo de **~50.000 preguntas/mes** (no uniforme:
concentrado de lunes a viernes, en horario laboral, a nivel país → picos en horas pico).

## Decisión

Mover los contadores a **Firestore** (que ya se usa para usuarios/auditoría) y
**eliminar Memorystore**. Implementación:
- `ratelimit.ts`: ventana fija de 60s; `docId = ratelimit/{key}-{minuto}`. Distintas
  IPs/sesiones escriben en documentos distintos → sin contención.
- `budget.ts`: contador por sesión (`budget_session/{sid}`) y global diario
  (`budget_global/{YYYY-MM-DD}`). Incremento atómico vía transacción de Firestore.
- TTL field `expireAt` para que una TTL policy limpie los contadores viejos.

## Análisis de carga (¿afecta en picos?)

```
50.000/mes ÷ 22 días hábiles            = ~2.273/día
÷ ~10 horas activas                     = ~227/hora (promedio)
× 2-3 (hora pico)                       = ~450-680/hora pico
÷ 3600                                  = ~0,13-0,19 escrituras/seg (hora pico)
× 3 (minuto pico dentro de la hora)     = ~0,4-0,6 escrituras/seg (pico agudo)
```

El **único documento con contención** es el contador global diario (todas las
peticiones lo incrementan). Su pico real ~**0,6 escrituras/seg** está **por debajo
del límite ~1 escritura/seg por documento de Firestore**. Los contadores por IP/sesión
se reparten en miles de documentos → cero contención. Cloud Armor limita ráfagas por
IP en el borde, así que nadie puede martillar el contador global.

**Conclusión: a 50k/mes con picos país, Firestore aguanta con holgura.**

### Capa gratis (costo $0)

~4 contadores por petición (ip + sid + budget-sesión + budget-global), cada uno 1
lectura + 1 escritura (transacción): 50k × 4 = ~200k lecturas + 200k escrituras/mes.
Límite gratis: 1,5M lecturas/mes y 600k escrituras/mes → **dentro de la capa gratis = ~$0**.

## Consecuencias

- (+) **Ahorro de $35-100/mes** (Memorystore eliminado). Infra cae a ~$35-75/mes.
- (+) Un servicio gestionado menos; el contador de presupuesto queda **durable**
  (sobrevive reinicios; Redis básico no).
- (−) Latencia por operación ~20-50ms (vs ~1ms de Redis). Imperceptible: la respuesta
  del chat tarda segundos por el LLM.
- (−) Límite ~1 escritura/seg por documento. Irrelevante a este volumen; si se superara
  (>~2,5M/mes), migrar el contador global a **sharded counter** (N documentos).

## Cuándo reconsiderar (volver a Redis/sharding)

- Volumen sostenido > ~1 escritura/seg en el contador global (≈ >2,5M peticiones/mes).
- Necesidad de latencia < 5ms en el conteo.
- En ese caso: sharded counter en Firestore, o Memorystore, o Upstash.
