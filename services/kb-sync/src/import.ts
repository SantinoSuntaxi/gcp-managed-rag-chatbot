import { createHash } from "node:crypto";

// Lógica PURA de kb-sync (sin IO) — fácil de testear.
// Sincroniza objetos de GCS hacia Vertex AI Search usando el formato
// "Documents with Metadata (RAG)": JSONL con id + structData + content.uri.
// NÚCLEO CRÍTICO (calidad del RAG) — ver CLAUDE.md y ADR-0003.

export type GcsEventKind = "finalized" | "deleted";

export type Action =
  | { action: "import" }
  | { action: "purge" }
  | { action: "skip"; reason: string };

// Decide qué hacer con un objeto según su path y el tipo de evento.
// Solo procesa archivos .html bajo el prefijo de contenido.
// Los .meta.json NUNCA se indexan: se leen aparte como metadata del .html.
export function classifyEvent(name: string, kind: GcsEventKind, prefix: string): Action {
  if (!name.startsWith(prefix)) return { action: "skip", reason: "fuera del prefijo" };
  if (name.endsWith(".meta.json")) return { action: "skip", reason: "sidecar de metadata" };
  if (!name.endsWith(".html")) return { action: "skip", reason: "no es .html (ej. imagen)" };
  if (kind === "deleted") return { action: "purge" };
  return { action: "import" };
}

// documentId determinista a partir del path: mismo objeto → mismo id → upsert.
// sha1 hex (40 chars) cumple las restricciones de ID de Vertex AI Search.
export function documentIdFor(objectPath: string): string {
  return createHash("sha1").update(objectPath).digest("hex");
}

// Path del .meta.json hermano de un .html.
export function metaPathFor(htmlPath: string): string {
  return htmlPath.replace(/\.html$/, ".meta.json");
}

// Construye la línea JSONL que Vertex AI Search ingiere (dataSchema: "document").
// structData = metadata filtrable (categoría, precio, vigencia...).
// content.uri = el HTML real en GCS, que Vertex descarga, chunkea e indexa.
export function buildJsonlLine(
  docId: string,
  gcsUri: string,
  structData: Record<string, unknown>,
): string {
  return JSON.stringify({
    id: docId,
    structData,
    content: { mimeType: "text/html", uri: gcsUri },
  });
}
