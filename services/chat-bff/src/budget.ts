import type { Firestore } from "@google-cloud/firestore";
import { config } from "./config.js";
import { safeId } from "./db.js";

// Kill-switch de costos (anti-runaway) en Firestore — reemplaza a Redis (ADR-0009).
// Se evalúa ANTES de llamar a Dialogflow, que cobra por uso. Dos topes:
//   1. por sesión   -> frena a un usuario/bot individual abusivo.
//   2. global diario -> protege el presupuesto total aunque todo lo demás falle.
// NÚCLEO CRÍTICO — ver CLAUDE.md.
//
// Contención: el contador por sesión usa un doc por sesión (se reparten). El contador
// GLOBAL es un solo documento que todas las peticiones incrementan. A ~50k/mes el pico
// real es ~0.2-0.6 escrituras/seg sobre ese doc (muy por debajo del límite ~1/seg de
// Firestore). Cloud Armor limita ráfagas por IP en el borde antes de llegar aquí.
// Si algún día se supera 1/seg sostenido, migrar el contador global a sharded counter.

export interface BudgetDecision {
  allowed: boolean;
  reason?: "session_turns_exceeded" | "global_daily_exceeded";
}

// Incrementa atómicamente un contador y devuelve el nuevo valor.
async function bump(db: Firestore, path: [string, string], expireAt: Date): Promise<number> {
  const ref = db.collection(path[0]).doc(path[1]);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const next = (snap.exists ? (snap.get("count") as number) : 0) + 1;
    tx.set(ref, { count: next, expireAt }, { merge: true });
    return next;
  });
}

// Decrementa atómicamente un contador (nunca por debajo de 0). Para devolver un turno.
async function unbump(db: Firestore, path: [string, string]): Promise<number> {
  const ref = db.collection(path[0]).doc(path[1]);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const cur = snap.exists ? (snap.get("count") as number) : 0;
    const next = Math.max(0, cur - 1);
    tx.set(ref, { count: next }, { merge: true });
    return next;
  });
}

// BUDGET-1: devuelve un turno ya consumido cuando el agente falla ANTES de producir salida.
// Un error de Dialogflow (timeout, NOT_FOUND, cuota) no debe descontar del cupo diario
// global de toda la empresa: si lo hiciera, forzar errores reproducibles agotaría el
// kill-switch global y dejaría sin chatbot a todos (DoS de presupuesto).
export async function refundTurn(db: Firestore, sid: string, dayKey: string): Promise<void> {
  await unbump(db, ["budget_session", safeId(sid)]);
  await unbump(db, ["budget_global", safeId(dayKey)]);
}

export async function consumeTurn(db: Firestore, sid: string, dayKey: string): Promise<BudgetDecision> {
  const sessionTtl = new Date(Date.now() + config.SESSION_TTL_SECONDS * 2 * 1000);
  const sessionTurns = await bump(db, ["budget_session", safeId(sid)], sessionTtl);
  if (sessionTurns > config.BUDGET_MAX_TURNS_PER_SESSION) {
    return { allowed: false, reason: "session_turns_exceeded" };
  }

  const dayTtl = new Date(Date.now() + 26 * 3600 * 1000);
  const globalTurns = await bump(db, ["budget_global", safeId(dayKey)], dayTtl);
  if (globalTurns > config.BUDGET_MAX_TURNS_PER_DAY_GLOBAL) {
    return { allowed: false, reason: "global_daily_exceeded" };
  }

  return { allowed: true };
}
