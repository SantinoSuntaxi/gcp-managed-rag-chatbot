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

// Devuelve el published_at del doc TAL COMO ESTÁ en el Data Store. Comparándolo con el
// de la publicación recién hecha, el editor sabe si ESTA versión ya quedó indexada (no
// solo si existe una versión vieja). Mientras un import está en curso, el doc conserva el
// structData anterior, así que el published_at solo cambia cuando la importación termina.
//   string  = published_at indexado
//   null    = el doc aún no está (404)
//   undefined = sin Vertex configurado (entorno local)
export async function indexedPublishedAt(
  category: string,
  slug: string,
): Promise<string | null | undefined> {
  if (!project || !dataStore) return undefined;
  const host =
    location === "global" ? "discoveryengine.googleapis.com" : `${location}-discoveryengine.googleapis.com`;
  const docId = docIdFor(category, slug);
  const url = `https://${host}/v1/projects/${project}/locations/${location}/collections/default_collection/dataStores/${dataStore}/branches/default_branch/documents/${docId}`;
  try {
    const token = await auth.getAccessToken();
    if (!token) return null;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}`, "x-goog-user-project": project },
    });
    if (!res.ok) return null; // 404 = todavía no está
    const doc = (await res.json()) as { structData?: { published_at?: string } };
    return doc.structData?.published_at ?? null;
  } catch {
    return null;
  }
}
