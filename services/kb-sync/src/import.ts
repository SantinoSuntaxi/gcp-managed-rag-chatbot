import { createHash } from "node:crypto";

// Sincroniza un objeto de GCS hacia el Data Store de Vertex AI Search.
// Idempotente por documentId (Eventarc puede entregar duplicados — ver ADR-0003).
// NÚCLEO CRÍTICO (calidad del RAG) — ver CLAUDE.md.

export type GcsEventKind = "finalized" | "deleted";

export interface GcsEvent {
  bucket: string;
  name: string; // path del objeto, ej. content/planes/fibra-100.html
  kind: GcsEventKind;
}

// documentId determinista a partir del path: mismo objeto -> mismo id -> upsert.
export function documentIdFor(objectPath: string): string {
  return createHash("sha1").update(objectPath).digest("hex");
}

export interface VertexImporter {
  importDocument(docId: string, gcsUri: string): Promise<void>;
  purgeDocument(docId: string): Promise<void>;
}

export async function syncEvent(ev: GcsEvent, importer: VertexImporter): Promise<{ docId: string; action: string }> {
  const docId = documentIdFor(ev.name);
  if (ev.kind === "deleted") {
    await importer.purgeDocument(docId);
    return { docId, action: "purged" };
  }
  await importer.importDocument(docId, `gs://${ev.bucket}/${ev.name}`);
  return { docId, action: "imported" };
}
