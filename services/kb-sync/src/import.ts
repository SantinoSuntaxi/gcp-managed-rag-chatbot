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

// KBSYNC-1: el .meta.json lo escribe la app de ingesta, pero kb-sync NO debe confiar
// ciegamente en su contenido como structData de Vertex. Se filtra a una allow-list de
// claves con tipos simples (string/number/string[]) y se acotan tamaños, descartando todo
// lo demás. Defensa en profundidad ante metadata arbitraria/inflada si el IAM del bucket
// se relajara o un objeto se escribiera por otra vía.
const ALLOWED_META_KEYS = [
  "slug", "title", "category", "product", "tags",
  "price", "currency", "valid_from", "valid_until", "author", "published_at",
];

export function sanitizeStructData(meta: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of ALLOWED_META_KEYS) {
    const v = meta[key];
    if (v === undefined || v === null) continue;
    if (typeof v === "string") out[key] = v.slice(0, 2000);
    else if (typeof v === "number" && Number.isFinite(v)) out[key] = v;
    else if (Array.isArray(v)) {
      out[key] = v.filter((x) => typeof x === "string").slice(0, 50).map((x) => (x as string).slice(0, 200));
    }
  }
  return out;
}

// Construye la línea JSONL que Vertex AI Search ingiere (dataSchema: "document").
// structData = metadata filtrable YA saneada (categoría, precio, vigencia...).
// content.uri = el HTML real en GCS, que Vertex descarga, chunkea e indexa.
export function buildJsonlLine(
  docId: string,
  gcsUri: string,
  structData: Record<string, unknown>,
): string {
  return JSON.stringify({
    id: docId,
    structData: sanitizeStructData(structData),
    content: { mimeType: "text/html", uri: gcsUri },
  });
}
