import { Storage } from "@google-cloud/storage";

// Cliente de Storage. En local apunta al emulador fake-gcs vía STORAGE_EMULATOR_HOST.
// En GCP usa Application Default Credentials de la service account de Cloud Run.
const storage = new Storage(
  process.env.STORAGE_EMULATOR_HOST ? { apiEndpoint: process.env.STORAGE_EMULATOR_HOST, projectId: "local" } : {},
);

const bucketName = process.env.KB_BUCKET ?? "telco-rag-kb-dev";
const prefix = process.env.INGESTION_GCS_PREFIX ?? "content/";

export interface DocumentMeta {
  slug: string; // identifica el doc; deriva el path en GCS
  title: string;
  category: string;
  product?: string;
}

// Guarda el contenido del editor como HTML + un sidecar JSON de metadata.
// Escribir en GCS dispara Eventarc -> kb-sync -> Vertex AI Search (ADR-0003).
export async function saveContent(meta: DocumentMeta, html: string): Promise<{ gcsPath: string }> {
  const bucket = storage.bucket(bucketName);
  const base = `${prefix}${meta.category}/${meta.slug}`;
  await bucket.file(`${base}.html`).save(html, { contentType: "text/html; charset=utf-8" });
  await bucket.file(`${base}.meta.json`).save(JSON.stringify(meta, null, 2), {
    contentType: "application/json",
  });
  return { gcsPath: `${base}.html` };
}
