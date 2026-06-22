import { db } from "@/lib/db";

// Métricas OPERATIVAS leídas de Firestore (los contadores que ya escribe el chat-bff, mismo
// proyecto). Tolera ausencia/errores: NUNCA rompe el render del admin (devuelve 0), misma
// filosofía que audit.ts. Para analítica pesada (preguntas, tendencias) → BigQuery (ADR-0010).

interface DocSnap { exists: boolean; get(field: string): unknown }
export interface DbReader {
  collection(name: string): { doc(id: string): { get(): Promise<DocSnap> } };
}

export interface OperationalMetrics {
  chatTurnsToday: number;
}

function todayKey(): string {
  return new Date().toISOString().slice(0, 10); // YYYY-MM-DD, igual que dayKey() del chat-bff
}

export async function getOperationalMetrics(database: DbReader = db as unknown as DbReader): Promise<OperationalMetrics> {
  try {
    const snap = await database.collection("budget_global").doc(todayKey()).get();
    const count = snap.exists ? snap.get("count") : 0;
    return { chatTurnsToday: typeof count === "number" ? count : 0 };
  } catch {
    return { chatTurnsToday: 0 };
  }
}
