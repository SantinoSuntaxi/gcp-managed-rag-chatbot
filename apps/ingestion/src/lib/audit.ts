import { prisma } from "./db";

// Registro de auditoría: quién hizo qué y cuándo. Nunca debe romper el flujo
// principal — si falla, se loguea y se sigue.
export async function recordAudit(input: {
  userId?: string | null;
  action: string;
  target?: string;
  detail?: Record<string, unknown>;
}): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        userId: input.userId ?? null,
        action: input.action,
        target: input.target,
        detail: input.detail ? JSON.stringify(input.detail) : undefined,
      },
    });
  } catch (err) {
    console.error("[audit] no se pudo registrar", input.action, err);
  }
}
