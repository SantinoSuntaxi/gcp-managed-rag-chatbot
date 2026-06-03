import { Storage } from "@google-cloud/storage";

// Cliente de GCS para kb-sync:
//   - leer el .meta.json hermano del .html (la metadata)
//   - escribir el JSONL de import que Vertex AI Search consume (solo en GCP)
//
// NOTA: el SDK @google-cloud/storage v7 contra fake-gcs arma mal la URL de
// descarga (omite /storage/v1) → 404. Es un bug SOLO del emulador. Por eso en
// local leemos vía REST directo (path que fake-gcs sí sirve) y en GCP usamos el SDK.
const EMULATOR = process.env.STORAGE_EMULATOR_HOST;

const storage = new Storage(
  EMULATOR ? { apiEndpoint: EMULATOR, projectId: "local" } : {},
);

export async function readJson(bucket: string, path: string): Promise<Record<string, unknown>> {
  if (EMULATOR) {
    const url = `${EMULATOR}/storage/v1/b/${bucket}/o/${encodeURIComponent(path)}?alt=media`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`lectura emulador ${path}: HTTP ${res.status}`);
    return (await res.json()) as Record<string, unknown>;
  }
  const [buf] = await storage.bucket(bucket).file(path).download();
  return JSON.parse(buf.toString("utf8"));
}

export async function writeText(
  bucket: string,
  path: string,
  text: string,
  contentType: string,
): Promise<void> {
  // Solo se llama en modo GCP (el importer real). El SDK escribe bien a GCS real.
  await storage.bucket(bucket).file(path).save(text, { contentType });
}
