import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { syncEvent, type GcsEvent, type VertexImporter } from "./import.js";
import { makeVertexImporter } from "./vertex.js";

// Servicio disparado por Eventarc (CloudEvents sobre HTTP) ante cambios en el
// bucket de conocimiento. Traduce el evento y lo aplica al Data Store de Vertex.
// Ver ADR-0003 (sync casi-real-time vía One time + API).
//
// APP_MODE=local  → mock (loguea, no llama a GCP)
// APP_MODE=gcp    → DocumentServiceClient real de Vertex AI Search

const MODE = process.env.APP_MODE ?? "local";

function makeImporter(): VertexImporter {
  if (MODE === "gcp") {
    return makeVertexImporter();
  }
  // Mock para desarrollo local: imprime lo que haría sin tocar GCP.
  return {
    async importDocument(docId, gcsUri) {
      console.log(`[mock] ✓ import  docId=${docId}  uri=${gcsUri}`);
    },
    async purgeDocument(docId) {
      console.log(`[mock] ✓ purge   docId=${docId}`);
    },
  };
}

const importer = makeImporter();
const app = new Hono();

app.get("/healthz", (c) => c.json({ ok: true, mode: MODE }));

// Eventarc entrega el evento de Storage como CloudEvent (HTTP).
// Extraemos bucket/name/tipo del body y del header ce-type.
app.post("/", async (c) => {
  const ce = await c.req.json().catch(() => null);
  if (!ce?.bucket || !ce?.name) return c.json({ error: "bad_event" }, 400);

  const ceType: string = c.req.header("ce-type") ?? "";
  const kind = ceType.includes("deleted") ? "deleted" : "finalized";
  const ev: GcsEvent = { bucket: ce.bucket, name: ce.name, kind };

  // Solo procesar objetos bajo el prefijo de contenido (ignora imágenes, temp, etc.)
  const prefix = process.env.INGESTION_GCS_PREFIX ?? "content/";
  if (!ev.name.startsWith(prefix)) {
    console.log(`[kb-sync] ignorado (fuera del prefijo ${prefix}): ${ev.name}`);
    return c.json({ skipped: true });
  }

  try {
    const result = await syncEvent(ev, importer);
    return c.json({ ok: true, ...result });
  } catch (err) {
    // 5xx → Eventarc reintenta con backoff exponencial.
    // Tras N fallos consecutivos → dead-letter topic (configurar en Fase 4).
    console.error("[kb-sync] sync failed", err);
    return c.json({ error: "sync_failed" }, 500);
  }
});

const port = Number(process.env.PORT ?? 8080);
serve({ fetch: app.fetch, port });
console.log(`kb-sync :${port}  APP_MODE=${MODE}`);

export { app };
