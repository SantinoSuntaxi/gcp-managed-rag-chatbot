import { DocumentServiceClient } from "@google-cloud/discoveryengine";
import type { VertexImporter } from "./import.js";

// Cliente real de Vertex AI Search (Discovery Engine).
// Usado cuando APP_MODE=gcp. En local (APP_MODE=local) se usa el mock en index.ts.
// NÚCLEO CRÍTICO — ver CLAUDE.md. No cambiar sin correr tests de contrato (T-205b).

function buildParent(): string {
  const project  = process.env.GCP_PROJECT_ID;
  const location = process.env.VERTEX_DATASTORE_LOCATION ?? "global";
  const store    = process.env.VERTEX_DATASTORE_ID;

  if (!project || !store) {
    throw new Error(
      "Faltan variables: GCP_PROJECT_ID y/o VERTEX_DATASTORE_ID. " +
      "Revisa el .env o la configuración de Cloud Run.",
    );
  }
  // Ruta canónica de la API de Discovery Engine
  return `projects/${project}/locations/${location}/collections/default_collection/dataStores/${store}/branches/default_branch`;
}

function buildClient(): DocumentServiceClient {
  const location = process.env.VERTEX_DATASTORE_LOCATION ?? "global";
  // Endpoint regional para latencia óptima. "global" usa el endpoint global.
  const apiEndpoint =
    location === "global"
      ? "discoveryengine.googleapis.com"
      : `${location}-discoveryengine.googleapis.com`;

  return new DocumentServiceClient({ apiEndpoint });
}

export function makeVertexImporter(): VertexImporter {
  const client = buildClient();
  const parent = buildParent();

  return {
    async importDocument(docId: string, gcsUri: string): Promise<void> {
      console.log(`[vertex] importando ${docId} desde ${gcsUri}`);

      // INCREMENTAL = upsert: agrega si no existe, reemplaza si ya existe.
      // Solo toca este documento; los demás no se ven afectados.
      const [operation] = await client.importDocuments({
        parent,
        gcsSource: {
          inputUris: [gcsUri],
          // "content" = documentos no estructurados (HTML, PDF, TXT…).
          // Cambiar a "document" si se usa JSONL con metadata explícita (ADR-0003 Fase 3).
          dataSchema: "content",
        },
        reconciliationMode: "INCREMENTAL",
      });

      // Esperar a que la operación asíncrona de GCP termine.
      await operation.promise();
      console.log(`[vertex] importado ${docId} desde ${gcsUri}`);
    },

    async purgeDocument(docId: string): Promise<void> {
      console.log(`[vertex] purgando ${docId}`);

      // Purga por docId. El ID se derivó determinísticamente del path en GCS
      // (documentIdFor en import.ts), así que es predecible.
      const [operation] = await client.purgeDocuments({
        parent,
        // Filtro por el docId que kb-sync generó al importar.
        filter: `id: ANY("${docId}")`,
        force: true, // confirma la eliminación sin prompt interactivo
      });

      await operation.promise();
      console.log(`[vertex] purgado ${docId}`);
    },
  };
}
