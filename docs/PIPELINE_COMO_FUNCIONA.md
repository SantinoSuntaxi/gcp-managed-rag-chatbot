# Cómo funciona el pipeline — De la edición al chatbot

> Documento técnico + explicativo. Explica qué hace cada componente de GCP,
> cómo se organizan los archivos en el bucket, y cómo el chatbot usa todo eso
> para responder preguntas.
> Verificado en producción con proyecto: my-gcp-project-dev — 2026-06-03.

---

## La pregunta que responde este documento

> "El editor publicó un documento. ¿Cómo llega eso a la respuesta del chatbot?"

---

## 1. Visión general del flujo

```
┌─────────────────────────────────────────────────────────────────────┐
│  EDITOR (app web interna — solo IPs de la empresa)                 │
│  http://localhost:3002 (local) / Cloud Run (producción)            │
│  Escribe en TipTap → elige categoría, precio, vigencia → Publicar  │
└────────────────────────┬────────────────────────────────────────────┘
                         │ 1. Guarda 2 archivos en GCS
                         ▼
┌─────────────────────────────────────────────────────────────────────┐
│  BUCKET GCS: my-kb-bucket-dev                              │
│  content/planes-internet/fibra-100.meta.json   ← metadata          │
│  content/planes-internet/fibra-100.html        ← el contenido      │
└────────────────────────┬────────────────────────────────────────────┘
                         │ 2. La app avisa a kb-sync (ping HTTP)
                         ▼
┌─────────────────────────────────────────────────────────────────────┐
│  KB-SYNC (Cloud Run)                                               │
│  - Lee el .meta.json del bucket                                    │
│  - Construye un archivo JSONL con id + metadata + uri del HTML     │
│  - Llama a la API de Vertex AI Search: importDocuments             │
└────────────────────────┬────────────────────────────────────────────┘
                         │ 3. Importa el documento con metadata
                         ▼
┌─────────────────────────────────────────────────────────────────────┐
│  VERTEX AI SEARCH — DATA STORE                                     │
│  - Descarga el HTML del bucket                                     │
│  - Lo parsea con Layout Parser (entiende H1/H2/tablas)             │
│  - Lo divide en chunks de 800 tokens                               │
│  - Calcula embeddings (vectores) de cada chunk                     │
│  - Indexa chunks + vectores + metadata → listo para búsqueda       │
└────────────────────────┬────────────────────────────────────────────┘
                         │ 4. El chatbot busca aquí al recibir preguntas
                         ▼
┌─────────────────────────────────────────────────────────────────────┐
│  CONVERSATIONAL AGENTS (Dialogflow CX) + DATA STORE HANDLER       │
│  Usuario pregunta: "¿cuánto cuesta el plan de fibra?"              │
│  - Busca en el Data Store por semántica + metadata                 │
│  - Encuentra chunks relevantes del fibra-100.html                  │
│  - Genera respuesta grounded (basada en el contenido real)         │
│  - Devuelve respuesta + citaciones                                 │
└─────────────────────────────────────────────────────────────────────┘
```

---

## 2. La estructura de carpetas en el bucket

### Cómo se organiza

```
my-kb-bucket-dev/
│
├── content/                          ← TODO el conocimiento del chatbot
│   ├── planes-internet/              ← una carpeta por CATEGORÍA
│   │   ├── fibra-100.html
│   │   ├── fibra-100.meta.json
│   │   ├── fibra-300.html
│   │   └── fibra-300.meta.json
│   │
│   ├── television/
│   │   ├── tv-basico.html
│   │   └── tv-basico.meta.json
│   │
│   ├── telefonia/
│   │   ├── linea-hogar.html
│   │   └── linea-hogar.meta.json
│   │
│   ├── promociones/
│   │   ├── promo-julio-triple-play.html
│   │   └── promo-julio-triple-play.meta.json
│   │
│   ├── precios/
│   │   ├── tarifario-internet-2026.html
│   │   └── tarifario-internet-2026.meta.json
│   │
│   ├── soporte/
│   │   ├── como-reportar-averia.html
│   │   └── como-reportar-averia.meta.json
│   │
│   └── faq/
│       ├── preguntas-frecuentes-internet.html
│       └── preguntas-frecuentes-internet.meta.json
│
├── images/                           ← imágenes subidas desde TipTap
│   ├── a1b2c3d4-uuid.jpg
│   └── e5f6g7h8-uuid.png
│
└── import/                           ← JSONL generados por kb-sync
    ├── c9bc3ace1eb7...jsonl          ← uno por documento
    └── 7a8b9c0d1e2f...jsonl
```

### La categoría = la carpeta

Cuando el editor elige **categoría** en la app, eso determina la subcarpeta en
el bucket. Ejemplos:

| Categoría en la app | Carpeta en GCS |
|---|---|
| Planes Internet | `content/planes-internet/` |
| Televisión | `content/television/` |
| Promociones | `content/promociones/` |
| Manual de Soporte | `content/soporte/` |
| Preguntas Frecuentes | `content/faq/` |

### El slug = el nombre del archivo

El **slug** que el editor escribe en la app (ej. `fibra-100-enero`) se convierte
en el nombre del archivo: `fibra-100-enero.html` y `fibra-100-enero.meta.json`.

**Regla:** si el editor republica un documento con el **mismo slug**, el archivo
en GCS se sobreescribe y Vertex AI Search actualiza ese documento (upsert).
Si usa un **slug diferente**, se crea un documento nuevo.

---

## 3. Los dos archivos por documento

Por cada documento publicado siempre se crean exactamente dos archivos:

### El `.html` — lo que lee el chatbot

```html
<!-- content/planes-internet/fibra-100.html -->
<h1>Plan Fibra 100 Mbps</h1>

<h2>Características principales</h2>
<ul>
  <li><strong>Precio:</strong> $35/mes</li>
  <li><strong>Velocidad de bajada:</strong> 100 Mbps</li>
  <li><strong>Velocidad de subida:</strong> 20 Mbps</li>
</ul>

<h2>¿Qué incluye?</h2>
<ul>
  <li>Router WiFi 6 sin costo adicional</li>
  <li>Soporte técnico 24/7</li>
</ul>

<h2>¿Cómo contratar?</h2>
<ol>
  <li>Llama al 1800-TELCO o visita nuestra web</li>
  <li>Un asesor verificará cobertura en tu zona</li>
</ol>
```

Vertex AI Search descarga este HTML, lo chunkea por sección (H1/H2 son
fronteras naturales de chunks), calcula embeddings y lo indexa.

### El `.meta.json` — los filtros del chatbot

```json
{
  "slug": "fibra-100",
  "title": "Plan Fibra 100 Mbps",
  "category": "planes-internet",
  "product": "internet",
  "price": 35,
  "currency": "USD",
  "valid_until": "2026-12-31",
  "tags": ["fibra", "hogar", "100mbps"],
  "author": "admin@telco.local",
  "published_at": "2026-06-03T18:00:00Z"
}
```

Esta metadata **no la lee el usuario** directamente — la usa Vertex AI Search
para filtrar resultados ANTES de generar una respuesta.

---

## 4. El JSONL — el puente entre GCS y Vertex

kb-sync une los dos archivos en un JSONL que Vertex entiende:

```json
{
  "id": "c9bc3ace1eb7846ef03040da1792b424ac160ce5",
  "structData": {
    "slug": "fibra-100",
    "title": "Plan Fibra 100 Mbps",
    "category": "planes-internet",
    "price": 35,
    "valid_until": "2026-12-31",
    "tags": ["fibra", "hogar"]
  },
  "content": {
    "mimeType": "text/html",
    "uri": "gs://my-kb-bucket-dev/content/planes-internet/fibra-100.html"
  }
}
```

- **`id`**: SHA1 del path del archivo → determinista (mismo doc = mismo id = upsert)
- **`structData`**: la metadata filtrable
- **`content.uri`**: dónde está el HTML → Vertex lo descarga y lo indexa

---

## 5. Qué hace Vertex AI Search con el HTML

Una vez recibe el JSONL, Vertex hace 4 cosas internamente:

### 5.1 Parsear (Layout Parser)

Lee el HTML entendiendo la estructura:
```
H1 = título del documento
H2 = sección
H3 = subsección
<table> = tabla de datos (ej: comparativa de planes)
<ul>/<ol> = listas de características
<blockquote> = notas importantes
```

### 5.2 Chunkear (800 tokens, con ancestros)

Divide el documento en trozos de max 800 tokens, respetando las fronteras de
secciones. Con "Include ancestor headings" activo, cada chunk lleva su contexto:

```
Chunk 1:
  [Plan Fibra 100 Mbps > Características principales]
  Precio: $35/mes, Velocidad: 100 Mbps...

Chunk 2:
  [Plan Fibra 100 Mbps > ¿Qué incluye?]
  Router WiFi 6 sin costo adicional...

Chunk 3:
  [Plan Fibra 100 Mbps > ¿Cómo contratar?]
  Llama al 1800-TELCO...
```

Sin los ancestros, el Chunk 2 solo diría "Router WiFi 6..." y el bot no sabría
a qué plan pertenece.

### 5.3 Calcular embeddings

Convierte cada chunk en un vector numérico (cientos de dimensiones) que
representa su significado semántico. "costo del servicio" y "precio del plan"
tendrán vectores similares aunque usen palabras distintas.

### 5.4 Indexar

Guarda chunks + vectores + metadata en su índice interno. Listo para búsqueda.

### 5.5 Cómo la ingesta confirma "indexado" (feedback al editor)

Publicar **solo escribe en GCS** (rápido); la importación a Vertex ocurre después, async.
Para que el editor muestre **"✅ Indexado"** (no solo "guardado"), tras publicar consulta el
Data Store en bucle:

```
Editor publica → recuerda el published_at de ESTA versión
   → cada ~6s: documents.get del docId (sha1 de la ruta, igual que kb-sync)
   → ¿structData.published_at == el de esta versión?  → sí → "✅ Indexado"
```

Compara el **`published_at`**, no solo "¿existe el doc?": mientras un import está en curso, el
documento conserva el `structData` anterior, así que ese campo **solo cambia cuando la
importación termina**. Por eso el editor espera a que **esa** versión quede indexada, incluso
al re-publicar (actualizar) un documento que ya existía.

> ⚠️ kb-sync **no espera** a que termine la importación (es una operación larga de minutos); si
> esperara, Eventarc superaría su deadline y reenviaría el evento → imports en cascada. Por eso
> el editor consulta el Data Store directamente para saber cuándo terminó. Ver
> [LECCIONES_APRENDIDAS.md](LECCIONES_APRENDIDAS.md) (2026-06-19).

---

## 6. Cómo el chatbot usa todo esto al responder

Cuando un usuario pregunta en el widget:

```
Usuario: "¿cuánto cuesta internet de 100 megas?"
```

### Paso 1 — Conversational Agents recibe la pregunta

El widget → BFF → Dialogflow CX → Data Store Handler.

### Paso 2 — Vertex busca por semántica + metadata

Convierte la pregunta en un vector y busca los chunks más cercanos.
También aplica filtros de metadata:
```
valid_until >= hoy    ← no citar planes vencidos
category = planes-internet  ← en el contexto de la conversación
```

Encuentra: Chunk 1 del `fibra-100.html` (el de las características).

### Paso 3 — Gemini genera la respuesta

Con los chunks encontrados como contexto, Gemini genera:
```
"El Plan Fibra 100 Mbps tiene un costo de $35 al mes e incluye
velocidades de 100 Mbps de bajada. Para contratarlo puedes
llamar al 1800-TELCO o visitar la web."
```

Con citación: `Fuente: Plan Fibra 100 Mbps`.

### Paso 4 — El usuario recibe la respuesta en el widget

En tiempo real (streaming SSE), la respuesta aparece en el chat.

---

## 7. Cómo organizar el contenido (guía para editores)

### Una categoría = un tipo de contenido

| Categoría | Qué va ahí | Ejemplos de slug |
|---|---|---|
| `planes-internet` | Todos los planes de internet | `fibra-100`, `fibra-300`, `cable-50` |
| `television` | Paquetes de TV | `tv-basico`, `tv-premium`, `tv-4k` |
| `telefonia` | Líneas fijas y móviles | `linea-hogar`, `movil-prepago` |
| `nube-publica` | Servicios GCP que revenden | `compute-engine-basico` |
| `nube-privada` | Infraestructura privada | `datacenter-colocacion` |
| `promociones` | Ofertas con fecha de vigencia | `promo-julio-triple-play` |
| `precios` | Tarifarios y listas de precios | `tarifario-internet-2026-q2` |
| `soporte` | Manuales y procedimientos internos | `como-reportar-averia`, `proceso-cambio-equipo` |
| `faq` | Preguntas frecuentes | `faq-internet`, `faq-facturacion` |

### Reglas importantes para el editor

**1. El slug identifica el documento para siempre**
```
fibra-100   → content/planes-internet/fibra-100.html
```
Si cambias el slug, creas un documento NUEVO en el chatbot (el anterior sigue).
Usa siempre el mismo slug para actualizar el mismo documento.

**2. La vigencia controla qué ve el chatbot**
```
valid_until: 2026-07-31
```
Después de esa fecha, Vertex filtra ese documento automáticamente. El chatbot
no citará una promoción vencida. Si la promo se extiende, republica con la
nueva fecha ANTES de que venza.

**3. Las imágenes necesitan texto descriptivo**
Vertex indexa el alt text y el texto alrededor de las imágenes. Si subes un
flyer de promoción:
- Agrega un párrafo describiendo los precios y condiciones
- Escribe un alt text completo al subir la imagen

**4. Usa los títulos H1/H2/H3**
Son las fronteras de chunks. Un documento bien estructurado en secciones
produce chunks más precisos y respuestas más exactas del chatbot.

---

## 8. Cómo se actualiza el chatbot cuando el editor cambia algo

```
Editor modifica "fibra-100" y hace clic en Publicar
    ↓ (instantáneo)
GCS sobreescribe fibra-100.html y fibra-100.meta.json
    ↓ (la app hace ping a kb-sync automáticamente)
kb-sync construye JSONL actualizado y llama a Vertex importDocuments (INCREMENTAL)
    ↓ (1-5 minutos: Vertex re-indexa solo ese documento)
El chatbot responde con el contenido nuevo
```

Solo se re-indexa el documento que cambió. Los otros 99 documentos no se tocan.

---

## 9. Qué pasa si el editor borra un documento

```
Editor elimina el archivo desde la app (próximamente)
    ↓
GCS elimina fibra-100.html → Eventarc dispara evento "deleted"
    ↓
kb-sync llama purgeDocuments(docId)
    ↓
Vertex elimina el documento del índice
El chatbot ya no puede citar ese documento
```

---

## 10. Resumen visual del pipeline activo

```
BUCKET: my-kb-bucket-dev
│
├── content/
│   └── planes-internet/
│       ├── plan-fibra-enero-2026.html      ✅ INDEXADO en Vertex
│       └── plan-fibra-enero-2026.meta.json
│
└── import/
    └── c9bc3ace...jsonl                    ✅ PROCESADO por Vertex

DATA STORE: my-kb-datastore_0000000000000
└── Documento indexado con:
    - Chunks del HTML (800 tokens, con encabezados padre)
    - Metadata: categoría, precio, vigencia, tags
    - Embeddings para búsqueda semántica
    - Layout Parser: entiende tablas y estructura HTML
```

---

## 11. Lo que falta por conectar (Roadmap)

| Fase | Qué falta | Estado |
|---|---|---|
| Fase 3 | Crear Conversational Agent en Dialogflow CX y conectarlo al Data Store | ⏳ Pendiente |
| Fase 3 | Widget del chatbot conectado al BFF que llama a Dialogflow | ⏳ Pendiente |
| Fase 4 | Cloud Armor: geo Ecuador + allow-list IPs de la empresa | ⏳ Pendiente |
| Fase 5 | BigQuery + Looker: qué preguntan, cuánto cuesta, sesiones | ⏳ Pendiente |

El Data Store ya tiene contenido indexado y listo. El siguiente paso es crear
el Conversational Agent que lo consume.
