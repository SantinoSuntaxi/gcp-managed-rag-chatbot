import { Storage } from "@google-cloud/storage";

// Cliente de Storage. En local apunta al emulador fake-gcs vía STORAGE_EMULATOR_HOST.
// En GCP usa Application Default Credentials de la service account de Cloud Run.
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
}

export interface DocumentEntry extends DocumentMeta {
  gcsPath: string;
  updated: string; // ISO; sirve para "ver cómo se actualiza" tras publicar
}

function basePath(meta: Pick<DocumentMeta, "slug" | "category">): string {
  return `${prefix}${meta.category}/${meta.slug}`;
}

// En local fake-gcs crea el bucket on-demand al subir; en GCP lo crea Terraform.
async function ensureBucket(): Promise<void> {
  if (!process.env.STORAGE_EMULATOR_HOST) return;
  const [exists] = await storage.bucket(bucketName).exists();
  if (!exists) await storage.createBucket(bucketName).catch(() => undefined);
}

// Guarda HTML + metadata. Escribir aquí dispara Eventarc -> kb-sync en GCP.
// En local lo simulamos con pingKbSync() para poder probar el pipeline completo.
export async function saveContent(meta: DocumentMeta, html: string): Promise<{ gcsPath: string }> {
  await ensureBucket();
  const bucket = storage.bucket(bucketName);
  const base = basePath(meta);
  await bucket.file(`${base}.html`).save(html, { contentType: "text/html; charset=utf-8" });
  await bucket.file(`${base}.meta.json`).save(JSON.stringify(meta, null, 2), {
    contentType: "application/json",
  });
  await pingKbSync(`${base}.html`);
  return { gcsPath: `${base}.html` };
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
      updated: f.metadata.updated ?? "",
    });
  }
  return entries.sort((a, b) => b.updated.localeCompare(a.updated));
}

export async function getDocumentHtml(category: string, slug: string): Promise<string | null> {
  const file = storage.bucket(bucketName).file(`${basePath({ category, slug })}.html`);
  const [exists] = await file.exists();
  if (!exists) return null;
  const [buf] = await file.download();
  return buf.toString("utf8");
}

// Simula la entrega de Eventarc en local: notifica a kb-sync para que importe
// el documento al Data Store (en local solo loguea). En GCP no se usa: lo hace
// Eventarc de verdad. Ver ADR-0003.
async function pingKbSync(objectPath: string): Promise<void> {
  const url = process.env.KB_SYNC_URL;
  if (!url) return;
  try {
    await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", "ce-type": "google.cloud.storage.object.v1.finalized" },
      body: JSON.stringify({ bucket: bucketName, name: objectPath }),
    });
  } catch (err) {
    console.error("[gcs] ping a kb-sync falló (no bloquea la publicación)", err);
  }
}
