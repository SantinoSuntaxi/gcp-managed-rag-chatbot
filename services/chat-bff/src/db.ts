import { Firestore } from "@google-cloud/firestore";

// Firestore para contadores de rate-limit y presupuesto (reemplaza a Redis).
//   - local: usa el emulador vía FIRESTORE_EMULATOR_HOST (sin credenciales).
//   - GCP:   usa ADC de la service account de Cloud Run.
// Por qué Firestore y no Memorystore: a este volumen (~50k/mes) Firestore está en
// la capa gratis y es durable; Memorystore cuesta $35-100/mes always-on. Ver ADR-0009.
const projectId = process.env.GOOGLE_CLOUD_PROJECT ?? "telco-rag-dev";

export const db = new Firestore({ projectId });

// Firestore no permite '/' en IDs de documento; sanitizamos las claves (IPs, sids).
export function safeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 200);
}
