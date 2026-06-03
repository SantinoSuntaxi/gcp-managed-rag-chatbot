import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { syncEvent, type GcsEvent, type VertexImporter } from "./import.js";

// Servicio disparado por Eventarc (CloudEvents sobre HTTP) ante cambios en el
// bucket de conocimiento. Traduce el evento y lo aplica al Data Store.
// Ver ADR-0003 (sync casi-real-time).

const MODE = process.env.APP_MODE ?? "local";

// Importador conmutable: en local solo loguea; en gcp llama a la API real.
const importer: VertexImporter =
  MODE === "gcp"
    ? {
        async importDocument(docId, gcsUri) {
          // TODO(T-204): @google-cloud/discoveryengine DocumentServiceClient.importDocuments
          throw new Error(`importDocument real no implementado (Fase 2): ${docId} ${gcsUri}`);
        },
        async purgeDocument(docId) {
          throw new Error(`purgeDocument real no implementado (Fase 2): ${docId}`);
        },
      }
    : {
        async importDocument(docId, gcsUri) {
          console.log(`[mock] import ${docId} <- ${gcsUri}`);
        },
        async purgeDocument(docId) {
          console.log(`[mock] purge ${docId}`);
        },
      };

const app = new Hono();
app.get("/healthz", (c) => c.json({ ok: true, mode: MODE }));

// Eventarc entrega el evento de Storage como CloudEvent. Extraemos bucket/name/tipo.
app.post("/", async (c) => {
  const ce = await c.req.json().catch(() => null);
  if (!ce?.bucket || !ce?.name) return c.json({ error: "bad_event" }, 400);

  const type: string = c.req.header("ce-type") ?? "";
  const kind = type.includes("deleted") ? "deleted" : "finalized";
  const ev: GcsEvent = { bucket: ce.bucket, name: ce.name, kind };

  // Solo procesar objetos bajo el prefijo de contenido (ignora ruido).
  if (!ev.name.startsWith(process.env.INGESTION_GCS_PREFIX ?? "content/")) {
    return c.json({ skipped: true });
  }

  try {
    const result = await syncEvent(ev, importer);
    return c.json({ ok: true, ...result });
  } catch (err) {
    // 5xx -> Eventarc reintenta con backoff; tras N fallos va al dead-letter.
    console.error("sync failed", err);
    return c.json({ error: "sync_failed" }, 500);
  }
});

const port = Number(process.env.PORT ?? 8080);
serve({ fetch: app.fetch, port });
console.log(`kb-sync escuchando en :${port} (MODE=${MODE})`);

export { app };
