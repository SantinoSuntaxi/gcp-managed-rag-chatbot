# Estado actual del proyecto — Punto de retomada

> Nota de handoff para continuar el trabajo. Última sesión: 2026-06-04.
> Próxima sesión: **afinar el playbook del agente + Fase 4 (despliegue Cloud Run)**.

---

## ✅ Lo que YA funciona (verificado end-to-end con GCP real)

```
Navegador (widget burbuja) → chat-bff (sesión+límites+budget) → Conversational Agents → Data Store
       ↑                                                                                      ↑
Editor (TipTap) → GCS real → kb-sync → Vertex AI Search ────────────────────────────────────┘
```

- **App de ingesta** (Next.js + TipTap): login con roles, editor con plantillas,
  imágenes (botón/paste/drag), metadata, vista previa. Corre en `localhost:3002`.
- **Auth + usuarios + auditoría**: Firestore (emulador local).
- **Pipeline a Vertex AI Search**: kb-sync genera JSONL con metadata e importa al
  Data Store real. **Probado end-to-end con `my-gcp-project-dev`.**
- **🆕 Chatbot RESPONDE de verdad** (Fase 3): el `chat-bff` (APP_MODE=gcp) llama al
  agente real `my-chat-agent` y responde con el contenido del bucket. Ver
  [FASE3_CONEXION_AGENTE.md](FASE3_CONEXION_AGENTE.md).
- **🆕 Widget probado en navegador**: burbuja flotante en `http://localhost:5500/demo.html`.
- **🆕 Contadores en Firestore** (no Redis — ADR-0009): rate-limit/budget verificados.
- **Controles de abuso del BFF**: 3000/día, 10/sesión,
  20/min por IP.

---

## 🔌 Estado de la conexión a GCP (IMPORTANTE)

El `docker-compose.yml` está en **MODO HÍBRIDO** (commiteado así):

| Servicio | Modo actual | Apunta a |
|---|---|---|
| `kb-sync` | ☁️ **gcp real** | Data Store `my-kb-datastore_0000000000000` |
| `ingestion` | bucket real | `my-kb-bucket-dev` (GCS real) |
| `firestore` | 🖥️ emulador local | usuarios/auditoría (no toca GCP) |
| `redis`, `chat-bff` | 🖥️ local | mock Dialogflow todavía |

**Depende de `gcp-key.json`** (raíz del proyecto). Este archivo:
- ✅ Existe en tu Mac (`2371 bytes`, permisos `0600`)
- ✅ Está en `.gitignore` — **NO se subió a GitHub** (es secreto)
- ⚠️ **Solo existe en tu Mac.** Si clonas el repo en otra máquina, hay que
  regenerarlo (ver `docs/GCP_SETUP.md` paso 7). Sin él, los contenedores
  `kb-sync` e `ingestion` no arrancan (falla el montaje del volumen).

---

## 🔄 Cómo retomar mañana

### Si los contenedores siguen corriendo
```bash
cd "/path/to/gcp-chat-rag-stream-data"
docker compose ps          # ver qué sigue arriba
```

### Si están apagados (reiniciaste el Mac, etc.)
```bash
cd "/path/to/gcp-chat-rag-stream-data"

# 1. Verificar que la llave existe
ls -la gcp-key.json        # debe existir; si no → regenerar (GCP_SETUP.md paso 7)

# 2. (Si el token de gcloud expiró) re-loguear
gcloud auth login --no-launch-browser

# 3. Levantar todo
docker compose up -d

# 4. Verificar
curl http://localhost:8081/healthz   # kb-sync → {"ok":true,"mode":"gcp"}
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3002/   # ingesta → 307
```

### Probar que el pipeline sigue vivo
```bash
./scripts/check-pipeline.sh content/planes-internet/plan-fibra-enero-2026.html
```

---

## 🔑 Datos clave del proyecto

| Dato | Valor |
|---|---|
| Proyecto GCP | `my-gcp-project-dev` |
| Bucket | `my-kb-bucket-dev` |
| Data Store ID | `my-kb-datastore_0000000000000` |
| Service Account | `kb-ingesta@my-gcp-project-dev.iam.gserviceaccount.com` |
| Repo GitHub | `DakyLabs/gcp-chat-rag-stream-data` |
| App local | http://localhost:3002 (admin@telco.local / Admin12345!) |
| Puertos | ingesta 3002, bff 8080, kb-sync 8081, firestore 8085, redis 6380, gcs 4443 |

---

## 📋 Próximos pasos (en orden) — ver ROADMAP.md

### Opción A — terminar que el chatbot RESPONDA (Fase 3)
Lo más satisfactorio: ver el chat funcionando.
- **T-302**: implementar `DialogflowCxClient` real en `services/chat-bff/src/dialogflow.ts`
  (hoy es mock que lanza error). Necesita: crear el agente Dialogflow CX + conectar
  el Data Store + dar rol `dialogflow.client` al SA.
- **T-304**: conectar el widget al BFF y probar en una página de prueba.

### Opción B — contenedores / despliegue (Fase 4) ← lo que mencionaste
Llevar todo a la nube.
- **T-401**: desplegar `chat-bff` a **Cloud Run** + Memorystore Redis (tier Standard HA).
- **T-402**: Global HTTPS LB + **Cloud Armor** (geo EC + WAF + rate-based ban DDoS).
- **T-403**: **Cloud CDN** para servir `widget.js`.
- **T-404**: Cloud Armor + IAP para la app de ingesta (solo IPs de la empresa).
- **T-405**: budget alerts de GCP.

> **Recomendación:** hacer **Fase 3 primero** (que el chatbot responda en local) y
> luego Fase 4 (desplegarlo). Desplegar algo que aún no responde es desplegar a ciegas.
> Pero si prefieres armar la infra de contenedores primero, también es válido —
> tú decides mañana.

---

## 🧠 Recordatorios de cómo trabajamos

- **Modelos:** Sonnet para implementar, Opus para arquitectura/seguridad. Yo te aviso.
- **Cada cambio:** commit con Conventional Commits + push a GitHub.
- **Documentación viva:** `docs/GCP_SETUP.md` (setup), `docs/COMANDOS_GCP.md` (comandos),
  `docs/PIPELINE_COMO_FUNCIONA.md` (cómo funciona), `docs/LECCIONES_APRENDIDAS.md` (baches).
- **Verificación local antes de GCP:** todo se prueba en Docker primero.

---

## ⚠️ Lo único a vigilar

1. **`gcp-key.json` es tu única copia local** de la credencial. No la borres. Si se
   pierde, se regenera (GCP_SETUP.md paso 7) — no es catastrófico.
2. **El modo híbrido gasta cuota real de GCP** al publicar (importaciones a Vertex).
   Es bajo costo, pero si no vas a probar, puedes parar kb-sync: `docker compose stop kb-sync`.
3. **No commitear nunca** `gcp-key.json` ni `.env` (ya están en `.gitignore`).
