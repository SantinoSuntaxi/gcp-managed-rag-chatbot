import type Redis from "ioredis";
import { config } from "./config.js";

// Kill-switch de costos (anti-runaway). Se evalúa ANTES de llamar a Dialogflow,
// que cobra por uso. Dos topes independientes:
//   1. por sesión   -> frena a un usuario/bot individual abusivo.
//   2. global diario -> protege el presupuesto total aunque todo lo demás falle.
// NÚCLEO CRÍTICO — ver CLAUDE.md. No cambiar sin actualizar test/budget.test.ts.

export interface BudgetDecision {
  allowed: boolean;
  reason?: "session_turns_exceeded" | "global_daily_exceeded";
}

export async function consumeTurn(redis: Redis, sid: string, dayKey: string): Promise<BudgetDecision> {
  const sessionTurns = await redis.incr(`budget:session:${sid}`);
  if (sessionTurns === 1) await redis.expire(`budget:session:${sid}`, config.SESSION_TTL_SECONDS * 2);
  if (sessionTurns > config.BUDGET_MAX_TURNS_PER_SESSION) {
    return { allowed: false, reason: "session_turns_exceeded" };
  }

  const globalTurns = await redis.incr(`budget:global:${dayKey}`);
  if (globalTurns === 1) await redis.expire(`budget:global:${dayKey}`, 60 * 60 * 26);
  if (globalTurns > config.BUDGET_MAX_TURNS_PER_DAY_GLOBAL) {
    return { allowed: false, reason: "global_daily_exceeded" };
  }

  return { allowed: true };
}
