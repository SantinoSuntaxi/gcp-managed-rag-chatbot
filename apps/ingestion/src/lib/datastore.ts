import { GoogleAuth } from "google-auth-library";
import { createHash } from "node:crypto";

// Consulta al Data Store de Vertex AI Search para saber si un documento YA está
// indexado (no solo subido a GCS). Permite al editor mostrar "indexado", no solo
// "guardado". El docId es el sha1 de la ruta del objeto, IGUAL que kb-sync
// (documentIdFor en services/kb-sync/src/import.ts) — así apuntan al mismo doc.

const project = process.env.GOOGLE_CLOUD_PROJECT ?? "";
const location = process.env.VERTEX_DATASTORE_LOCATION ?? "global";
const dataStore = process.env.VERTEX_DATASTORE_ID ?? "";
const prefix = process.env.INGESTION_GCS_PREFIX ?? "content/";

const auth = new GoogleAuth({ scopes: "https://www.googleapis.com/auth/cloud-platform" });

function docIdFor(category: string, slug: string): string {
  return createHash("sha1").update(`${prefix}${category}/${slug}.html`).digest("hex");
}

// true = ya está en el Data Store; false = aún no; null = sin Vertex configurado (local).
export async function isDocIndexed(category: string, slug: string): Promise<boolean | null> {
  if (!project || !dataStore) return null;
  const host =
    location === "global" ? "discoveryengine.googleapis.com" : `${location}-discoveryengine.googleapis.com`;
  const docId = docIdFor(category, slug);
  const url = `https://${host}/v1/projects/${project}/locations/${location}/collections/default_collection/dataStores/${dataStore}/branches/default_branch/documents/${docId}`;
  try {
    const token = await auth.getAccessToken();
    if (!token) return false;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}`, "x-goog-user-project": project },
    });
    return res.ok; // 200 = indexado/presente; 404 = todavía no
  } catch {
    return false;
  }
}
