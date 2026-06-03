import { initializeApp, getApps } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

// Firebase Admin SDK. Conexión:
//   - local: usa el emulador vía FIRESTORE_EMULATOR_HOST (sin credenciales).
//   - GCP:   usa Application Default Credentials de la service account de Cloud Run.
// Firestore es gestionado y replicado por Google: no hay instancia que administrar
// ni que "se caiga". Ver ADR-0008.
const projectId = process.env.GOOGLE_CLOUD_PROJECT ?? "telco-rag-dev";

if (!getApps().length) {
  initializeApp({ projectId });
}

export const db = getFirestore();

// Nombres de colección en un solo lugar.
export const USERS = "users";
export const AUDIT_LOGS = "auditLogs";
