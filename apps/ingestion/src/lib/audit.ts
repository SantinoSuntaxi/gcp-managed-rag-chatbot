import { db, AUDIT_LOGS } from "./db";

// Registro de auditoría: quién hizo qué y cuándo. Append-only en Firestore.
// Nunca debe romper el flujo principal — si falla, se loguea y se sigue.
export async function recordAudit(input: {
  userId?: string | null;
  action: string;
  target?: string;
  detail?: Record<string, unknown>;
}): Promise<void> {
  try {
    await db.collection(AUDIT_LOGS).add({
      userId: input.userId ?? null,
      action: input.action,
      target: input.target ?? null,
      detail: input.detail ? JSON.stringify(input.detail) : null,
      createdAt: new Date(),
    });
  } catch (err) {
    console.error("[audit] no se pudo registrar", input.action, err);
  }
}
