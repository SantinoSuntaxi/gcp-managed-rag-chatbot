import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { classifyEvent, documentIdFor, metaPathFor, buildJsonlLine, type GcsEventKind } from "./import.js";
import { readJson } from "./gcs.js";
import { makeVertexImporter, type VertexImporter } from "./vertex.js";

// Eventarc (CloudEvents HTTP) → sincroniza GCS hacia Vertex AI Search.
// Formato "Documents with Metadata (RAG)". Ver ADR-0003.
//
// APP_MODE=local → mock (loguea el JSONL, no toca GCP, pero SÍ lee meta de fake-gcs)
// APP_MODE=gcp   → importer real de Vertex AI Search

const MODE = process.env.APP_MODE ?? "local";
const PREFIX = process.env.INGESTION_GCS_PREFIX ?? "content/";
// KBSYNC-1: si se configura, solo se aceptan eventos del bucket de ingesta esperado
// (kb-sync no debe confiar en el `bucket` arbitrario del CloudEvent para leer/importar).
const INGESTION_BUCKET = process.env.KB_BUCKET ?? process.env.INGESTION_BUCKET ?? "";

function makeImporter(): VertexImporter {
  if (MODE === "gcp") return makeVertexImporter();
  // Mock local: imprime el JSONL exacto que se enviaría a Vertex (para validar formato).
  return {
    async importDocument({ docId, jsonlLine }) {
      console.log(`[mock] import ${docId}\n        JSONL: ${jsonlLine}`);
    },
    async purgeDocument(docId) {
      console.log(`[mock] purge ${docId}`);
    },
  };
}

const importer = makeImporter();
const app = new Hono();

app.get("/healthz", (c) => c.json({ ok: true, mode: MODE }));

app.post("/", async (c) => {
  const ce = await c.req.json().catch(() => null);
  if (!ce?.bucket || !ce?.name) return c.json({ error: "bad_event" }, 400);

  const ceType = c.req.header("ce-type") ?? "";
  const kind: GcsEventKind = ceType.includes("deleted") ? "deleted" : "finalized";
  const { bucket, name } = ce as { bucket: string; name: string };

  // KBSYNC-1: rechaza eventos de un bucket distinto al de ingesta (si está configurado).
  if (INGESTION_BUCKET && bucket !== INGESTION_BUCKET) {
    console.warn(`[kb-sync] bucket inesperado, evento rechazado: ${bucket}`);
    return c.json({ error: "unexpected_bucket" }, 403);
  }

  const decision = classifyEvent(name, kind, PREFIX);
  if (decision.action === "skip") {
    console.log(`[kb-sync] skip (${decision.reason}): ${name}`);
    return c.json({ skipped: true, reason: decision.reason });
  }

  const docId = documentIdFor(name);

  try {
    if (decision.action === "purge") {
      await importer.purgeDocument(docId);
      return c.json({ ok: true, action: "purged", docId });
    }

    // action === "import": leer la metadata hermana y construir el JSONL
    const meta = await readJson(bucket, metaPathFor(name));
    const jsonlLine = buildJsonlLine(docId, `gs://${bucket}/${name}`, meta);
    await importer.importDocument({ docId, jsonlLine, bucket });
    return c.json({ ok: true, action: "imported", docId });
  } catch (err) {
    // 5xx → Eventarc reintenta con backoff. Tras N fallos → dead-letter (Fase 4).
    // LOG-2: se loguean campos ACOTADOS (no el objeto de error completo, que arrastraría
    // URIs gs:// y detalle operativo del data store, útil para reconocimiento).
    const e = err as { code?: unknown; message?: unknown };
    console.error(`[kb-sync] sync failed docId=${docId} code=${String(e?.code ?? "")} msg=${String(e?.message ?? "")}`);
    return c.json({ error: "sync_failed" }, 500);
  }
});

const port = Number(process.env.PORT ?? 8080);
serve({ fetch: app.fetch, port });
console.log(`kb-sync :${port}  APP_MODE=${MODE}  prefix=${PREFIX}`);

export { app };
