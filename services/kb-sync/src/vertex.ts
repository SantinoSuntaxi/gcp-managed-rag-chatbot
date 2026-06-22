import { DocumentServiceClient } from "@google-cloud/discoveryengine";
import { writeText } from "./gcs.js";

// Importer real de Vertex AI Search (Discovery Engine), formato JSONL con metadata.
// NÚCLEO CRÍTICO — ver CLAUDE.md / ADR-0003. Tests de contrato: T-205b.

export interface ImportPayload {
  docId: string;
  jsonlLine: string; // línea JSONL ya construida (id + structData + content.uri)
  bucket: string;    // dónde escribir el JSONL de import
}

export interface VertexImporter {
  importDocument(p: ImportPayload): Promise<void>;
  purgeDocument(docId: string): Promise<void>;
}

function parent(): string {
  const project = process.env.GCP_PROJECT_ID;
  const location = process.env.VERTEX_DATASTORE_LOCATION ?? "global";
  const store = process.env.VERTEX_DATASTORE_ID;
  if (!project || !store) {
    throw new Error("Faltan GCP_PROJECT_ID y/o VERTEX_DATASTORE_ID");
  }
  return `projects/${project}/locations/${location}/collections/default_collection/dataStores/${store}/branches/default_branch`;
}

export function makeVertexImporter(): VertexImporter {
  const location = process.env.VERTEX_DATASTORE_LOCATION ?? "global";
  const apiEndpoint =
    location === "global"
      ? "discoveryengine.googleapis.com"
      : `${location}-discoveryengine.googleapis.com`;
  const client = new DocumentServiceClient({ apiEndpoint });

  return {
    async importDocument({ docId, jsonlLine, bucket }: ImportPayload): Promise<void> {
      // 1. Escribir el JSONL de import al bucket (un archivo por documento).
      const jsonlPath = `import/${docId}.jsonl`;
      await writeText(bucket, jsonlPath, jsonlLine, "application/x-ndjson");

      // 2. Importar ese JSONL. dataSchema "document" = JSONL con id/structData/content.
      //    INCREMENTAL = upsert solo de este documento (los demás no se tocan).
      //    NO esperamos operation.promise(): la importación es una operación LARGA
      //    (minutos). Si esperáramos, el handler de Eventarc excedería su deadline y
      //    Eventarc reenviaría el evento → cascada de imports del mismo doc. Lanzamos la
      //    operación y devolvemos rápido; Vertex la procesa async. Monitoreo/dead-letter: Fase 4.
      const [operation] = await client.importDocuments({
        parent: parent(),
        gcsSource: {
          inputUris: [`gs://${bucket}/${jsonlPath}`],
          dataSchema: "document",
        },
        reconciliationMode: "INCREMENTAL",
      });
      console.log(`[vertex] import lanzado ${docId} (operación ${operation.name ?? "?"})`);
    },

    async purgeDocument(docId: string): Promise<void> {
      // Borra UN documento por su nombre de recurso. OJO: NO usar purgeDocuments con
      // `filter: id: ANY(...)` — Discovery Engine NO soporta ese campo en el filtro de purga
      // ("Unsupported field in the filter query id", 400) y la purga nunca ocurría: el objeto
      // se borraba de GCS pero quedaba indexado y el bot seguía respondiéndolo.
      const name = `${parent()}/documents/${docId}`;
      try {
        await client.deleteDocument({ name });
        console.log(`[vertex] borrado del índice ${docId}`);
      } catch (err) {
        // Idempotente: si ya no estaba (NOT_FOUND = gRPC 5), no es error.
        if ((err as { code?: number }).code === 5) {
          console.log(`[vertex] ${docId} ya no estaba en el índice (NOT_FOUND)`);
          return;
        }
        throw err;
      }
    },
  };
}
