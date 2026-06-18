# Costos del sistema en GCP

> Estimado de costo mensual de operación en GCP y las decisiones de arquitectura
> tomadas para optimizarlo. Base: **50.000 preguntas-respuestas/mes**.
> Última actualización: 2026-06-04.
>
> ⚠️ Los precios de Conversational Agents/Gemini son estimados (rango). Confírmalos
> con la [calculadora de GCP](https://cloud.google.com/products/calculator) y, mejor
> aún, **midiendo el costo real** (ver sección 6).

---

## 1. Estimado mensual — todos los componentes (50k/mes)

| Componente | Para qué | Mín | Máx |
|---|---|---:|---:|
| 🔴 **Conversational Agents + Vertex Search (queries) + Gemini** | Motor del chat (respuestas generativas) | $300 | $850 |
| **Load Balancer + Cloud Armor** | Seguridad de borde (geo, DDoS, IPs) | $25 | $40 |
| **Vertex AI Search (almacenamiento)** | Guardar el contenido indexado | $5 | $20 |
| **Cloud Run** (2-3 servicios) | Tus contenedores (escala a cero) | $0 | $15 |
| **Cloud Storage** | Contenido + imágenes | $1 | $5 |
| **BigQuery** | Logs y analítica → Looker | $0 | $5 |
| **Firestore** | Usuarios + auditoría + contadores (rate/budget) | $0 | $1 |
| **Eventarc** | Disparador de kb-sync | $0 | $2 |
| **Secret Manager + Artifact Registry** | Secretos + imágenes de contenedor | $1 | $3 |
| **Red / egress** | Salida de datos | $1 | $5 |
| **TOTAL MENSUAL** | | **~$335** | **~$945** |

> Nota: **ya NO hay Memorystore (Redis)** — se eliminó (ver sección 3). Eso bajó el
> estimado anterior (~$370-1.050) a este (~$335-945).

### El número para planificar

```
Mínimo realista:   ~$335/mes
Más probable:      ~$450-600/mes
Máximo:            ~$945/mes
```

---

## 2. El 80% del costo es el motor de IA

```
Motor de IA (Conversational Agents + Gemini)  →  ~80% del costo  🔴
Toda la infraestructura (Run, LB/Armor, etc)  →  ~$35-75/mes     🟢
```

**Conclusión:** optimizar la base de datos o el cache no mueve la aguja. Lo que
mueve el costo es **cuántas respuestas generativas das**. Por eso:
1. El **kill-switch de presupuesto** (tope diario + mensual) es el control clave.
2. Las palancas de ahorro reales están en el motor de IA (sección 5).

---

## 3. Decisión de costo: Firestore en vez de Memorystore (Redis)

Los contadores de rate-limit y presupuesto se movieron de **Memorystore (Redis)**
a **Firestore**. Ver [ADR-0009](adr/0009-firestore-counters-sin-memorystore.md).

| | Memorystore (Redis) | Firestore |
|---|---|---|
| Costo/mes | **$35-100** always-on | **~$0** (capa gratis) |
| Velocidad | ~1 ms | ~20-50 ms (imperceptible) |
| Durabilidad | Básico pierde datos si falla | Durable |

**Ahorro: $35-100/mes (~$420-1.200/año).** La infraestructura bajó a la mitad.

### ¿Por qué se puede? Análisis de carga (50k/mes, L-V, país)

```
50.000/mes ÷ 22 días hábiles      = ~2.273/día
÷ ~10 horas activas               = ~227/hora
× 2-3 (hora pico)                 = ~450-680/hora pico
÷ 3600                            = ~0,19 escrituras/seg (hora pico)
× 3 (minuto más cargado)          = ~0,6 escrituras/seg (pico agudo)
```

El contador global diario (único documento con contención) tiene un pico real de
**~0,6 escrituras/seg**, por **debajo** del límite ~1/seg de Firestore. Los
contadores por IP/sesión se reparten en miles de documentos → cero contención.
**Aguanta con holgura.** Se reconsidera solo si se supera ~2,5M peticiones/mes (50x).

---

## 4. De dónde se consumen las métricas del chat

Para el control que quieres (cuántas peticiones/día, cuántas IPs, abuso):

| Métrica | Fuente |
|---|---|
| Qué preguntan, no-match, # conversaciones | **Conversational Agents** (dashboard propio) |
| Peticiones/día (incluidas bloqueadas), IPs únicas, cortes de budget | **chat-bff → BigQuery** |
| IPs bloqueadas, DDoS, geo | **Cloud Armor logs → BigQuery** |
| Latencia, errores por servicio | **Cloud Monitoring** |

**Clave:** Conversational Agents solo ve lo que pasó tus controles. Para "cuántas
IPs / quién abusó", la fuente de verdad es **tu BFF + Cloud Armor → BigQuery → Looker**
(Fase 5). BigQuery es analítico (lo correcto para logs); Firestore es transaccional
(lo correcto para usuarios/contadores). No se mezclan.

---

## 5. Palancas para bajar el costo del motor de IA

| Palanca | Ahorro | Detalle |
|---|---|---|
| **Gemini Flash** en vez de Pro | -50 a -70% del LLM | Modelo más barato, suficiente para FAQ/productos |
| **Caché de preguntas repetidas** | -20 a -40% | Las mismas preguntas no re-cobran |
| **Tope diario + mensual** | acota el techo | El kill-switch (3.000/día, 50.000/mes) |
| **Vertex AI Search Enterprise directo** | variable | Alternativa sin capa Dialogflow (ADR-0002) |

---

## 6. Cómo medir el costo REAL (no adivinar)

Ya estás conectado a GCP real. En vez de confiar en el estimado:

```
1. Conecta el agente Dialogflow (Fase 3)
2. Haz ~100 preguntas reales al bot
3. Mira el billing dashboard de GCP a los 2-3 días
4. (costo de 100 interacciones) × 500 = tu costo real de 50k/mes
```

Eso te da el número exacto para tu caso, mejor que cualquier estimado.

---

## 7. El ángulo de negocio (para tu propuesta)

```
~$450/mes ÷ 50.000 interacciones = ~$0,009 por interacción
```

Cada llamada a soporte humano de una telco cuesta **$2-5+**. Si el bot resuelve
50k consultas que habrían sido llamadas, el ahorro es **enorme**. Lo que le vendes
al cliente no es el costo del bot, sino el **ahorro en soporte**.

### Comparación con Xertica (referencia de mercado)

```
Xertica cobra:  $50.000 implementación + $1.000/mes consumo (40k interacciones)
Tu costo real:  ~$335-600/mes (probable, a 50k)
Tu margen si cobras $1.000/mes: ~$400-665/mes
```

La cotización de Xertica es **tarifa de mercado** de un partner de GCP. Tu ventaja:
lo construyes tú, conoces el costo real, y capturas el valor de la implementación.

> **Nota:** esto es solo el costo de operación mensual de GCP. La implementación
> (lo que un partner cobra ~$50k) la capturas tú al hacerla.

---

## 8. Resumen de decisiones de arquitectura por costo

| Decisión | ADR | Ahorro / razón |
|---|---|---|
| RAG gestionado (no self-hosted) | [0001](adr/0001-managed-rag-on-gcp.md) | Menos operación para 1 persona |
| Firestore en vez de Cloud SQL | [0008](adr/0008-firestore-en-vez-de-cloudsql.md) | ~$15-25/mes, escala a cero |
| Firestore para contadores (no Memorystore) | [0009](adr/0009-firestore-counters-sin-memorystore.md) | ~$35-100/mes |
| Cloud Run escala a cero | — | Pagas por uso, no por estar prendido |
| Kill-switch de presupuesto | [0004](adr/0004-widget-bff-pattern.md) | Acota el techo de gasto del motor de IA |
