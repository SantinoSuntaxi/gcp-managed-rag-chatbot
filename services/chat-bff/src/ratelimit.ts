import type { Firestore } from "@google-cloud/firestore";
import { safeId } from "./db.js";

// Rate limit por ventana fija de 60s en Firestore (reemplaza INCR+EXPIRE de Redis).
// El docId incluye la ventana (minuto) → cada minuto es un documento nuevo, así que
// distintas IPs/sesiones escriben en documentos distintos (sin contención).
// NÚCLEO CRÍTICO — ver CLAUDE.md / ADR-0009.

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
}

export async function checkRateLimit(
  db: Firestore,
  key: string,
  limitPerMin: number,
  now: number,
): Promise<RateLimitResult> {
  const window = Math.floor(now / 60);
  const ref = db.collection("ratelimit").doc(safeId(`${key}-${window}`));

  // Transacción: lee el contador actual y lo incrementa atómicamente.
  const count = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const current = snap.exists ? (snap.get("count") as number) : 0;
    const next = current + 1;
    // expireAt permite que una TTL policy de Firestore limpie las ventanas viejas.
    tx.set(ref, { count: next, expireAt: new Date((window + 2) * 60_000) }, { merge: true });
    return next;
  });

  return { allowed: count <= limitPerMin, remaining: Math.max(0, limitPerMin - count) };
}
