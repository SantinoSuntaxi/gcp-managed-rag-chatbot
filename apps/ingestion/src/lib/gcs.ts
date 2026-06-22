import { Storage } from "@google-cloud/storage";
import { randomUUID } from "node:crypto";

const storage = new Storage(
  process.env.STORAGE_EMULATOR_HOST
    ? { apiEndpoint: process.env.STORAGE_EMULATOR_HOST, projectId: "local" }
    : {},
);

const bucketName = process.env.KB_BUCKET ?? "telco-rag-kb-dev";
const prefix = process.env.INGESTION_GCS_PREFIX ?? "content/";

export interface DocumentMeta {
  slug: string;
  title: string;
  category: string;
  product?: string;
  tags?: string[];
  price?: number;
  currency?: string;
  valid_from?: string;
  valid_until?: string;
  author?: string;
  published_at?: string;
}

export interface DocumentEntry extends DocumentMeta {
  gcsPath: string;
  updated: string;
}

function basePath(meta: Pick<DocumentMeta, "slug" | "category">): string {
  return `${prefix}${meta.category}/${meta.slug}`;
}

async function ensureBucket(): Promise<void> {
  if (!process.env.STORAGE_EMULATOR_HOST) return;
  const [exists] = await storage.bucket(bucketName).exists();
  if (!exists) await storage.createBucket(bucketName).catch(() => undefined);
}

// Guarda HTML + metadata JSON. En GCP esto dispara Eventarc → kb-sync → Vertex.
// En local: pingKbSync() simula esa entrega. Ver ADR-0003.
export async function saveContent(
  meta: DocumentMeta,
  html: string,
): Promise<{ gcsPath: string; publishedAt: string }> {
  await ensureBucket();
  const bucket = storage.bucket(bucketName);
  const base = basePath(meta);

  const publishedAt = new Date().toISOString();
  const metaWithTimestamp: DocumentMeta = {
    ...meta,
    published_at: publishedAt,
  };

  // ORDEN IMPORTANTE: meta PRIMERO, html DESPUÉS.
  // kb-sync se dispara con el evento del .html y lee el .meta.json hermano;
  // si el html existiera antes que el meta, habría una condición de carrera.
  await bucket.file(`${base}.meta.json`).save(JSON.stringify(metaWithTimestamp, null, 2), {
    contentType: "application/json",
  });
  await bucket.file(`${base}.html`).save(html, { contentType: "text/html; charset=utf-8" });

  await pingKbSync(`${base}.html`);
  return { gcsPath: `${base}.html`, publishedAt };
}

export async function listDocuments(): Promise<DocumentEntry[]> {
  await ensureBucket();
  const [files] = await storage.bucket(bucketName).getFiles({ prefix });
  const entries: DocumentEntry[] = [];
  for (const f of files) {
    if (!f.name.endsWith(".meta.json")) continue;
    const [buf] = await f.download();
    const meta = JSON.parse(buf.toString("utf8")) as DocumentMeta;
    entries.push({
      ...meta,
      gcsPath: f.name.replace(/\.meta\.json$/, ".html"),
      updated: (f.metadata.updated as string | undefined) ?? "",
    });
  }
  return entries.sort((a, b) => b.updated.localeCompare(a.updated));
}

export async function getDocumentHtml(category: string, slug: string): Promise<string | null> {
  await ensureBucket();
  const file = storage.bucket(bucketName).file(`${basePath({ category, slug })}.html`);
  const [exists] = await file.exists();
  if (!exists) return null;
  const [buf] = await file.download();
  return buf.toString("utf8");
}

// ¿Ya existe un documento con esa categoría+slug? Para avisar de colisiones antes de sobrescribir.
export async function contentExists(category: string, slug: string): Promise<boolean> {
  await ensureBucket();
  const [exists] = await storage.bucket(bucketName).file(`${basePath({ category, slug })}.html`).exists();
  return exists;
}

// Borra el documento (.html + .meta.json) del bucket. Borra el .html PRIMERO para que el evento
// "deleted" dispare la purga del índice mientras el .meta.json aún existe (simétrico al orden de
// saveContent). En GCP esto requiere un trigger Eventarc de tipo "deleted"; en local lo simula
// pingKbSync(..., "deleted").
export async function deleteContent(category: string, slug: string): Promise<void> {
  await ensureBucket();
  const bucket = storage.bucket(bucketName);
  const base = basePath({ category, slug });
  await bucket.file(`${base}.html`).delete({ ignoreNotFound: true });
  await bucket.file(`${base}.meta.json`).delete({ ignoreNotFound: true });
  await pingKbSync(`${base}.html`, "deleted");
}

// Sube una imagen al prefijo images/ del bucket.
// Devuelve el path de GCS (sin bucket), que se usa en el proxy /api/images/...
export async function uploadImage(buffer: Buffer, ext: string, contentType: string): Promise<string> {
  await ensureBucket();
  const gcsPath = `images/${randomUUID()}.${ext}`;
  await storage.bucket(bucketName).file(gcsPath).save(buffer, { contentType });
  return gcsPath;
}

// Token de identidad (OIDC) del metadata server para invocar kb-sync, que en GCP exige
// autenticación. En local (sin metadata server) devuelve null y el ping va sin token
// (kb-sync local acepta sin auth). La audiencia es la URL de kb-sync.
async function getIdToken(audience: string): Promise<string | null> {
  try {
    const res = await fetch(
      `http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity?audience=${encodeURIComponent(audience)}`,
      { headers: { "Metadata-Flavor": "Google" }, signal: AbortSignal.timeout(2000) },
    );
    if (!res.ok) return null;
    return (await res.text()).trim();
  } catch {
    return null;
  }
}

// Notifica a kb-sync un cambio en GCS.
// IMPORTANTE (purga al eliminar): en GCP los FINALIZE (altas/ediciones) los entrega Eventarc,
// pero los DELETE NO llegan cuando el bucket tiene SOFT-DELETE activo (GCS no dispara
// OBJECT_DELETE en un borrado normal). Por eso este ping DIRECTO y AUTENTICADO es el que
// dispara la purga del índice al eliminar. Para no duplicar imports, en GCP solo se pinga el
// DELETE (el FINALIZE ya lo cubre Eventarc); en local (sin token/Eventarc) se pinga todo.
async function pingKbSync(
  objectPath: string,
  eventType: "finalized" | "deleted" = "finalized",
): Promise<void> {
  const url = process.env.KB_SYNC_URL;
  if (!url) return;
  const token = await getIdToken(url);
  if (token && eventType === "finalized") return; // FINALIZE en GCP ya lo entrega Eventarc
  try {
    await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "ce-type": `google.cloud.storage.object.v1.${eventType}`,
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ bucket: bucketName, name: objectPath }),
    });
  } catch (err) {
    console.error("[gcs] ping a kb-sync falló (no bloquea la operación)", err);
  }
}
