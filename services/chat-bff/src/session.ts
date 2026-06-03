import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { config } from "./config.js";

// Token de sesión del widget: HMAC firmado, corta vida, ligado al origen.
// El navegador no guarda secretos; solo este token opaco que el BFF valida.
// NÚCLEO CRÍTICO — ver CLAUDE.md. No cambiar sin actualizar test/session.test.ts.

export interface SessionPayload {
  sid: string;
  origin: string;
  exp: number; // epoch segundos
}

function sign(data: string): string {
  return createHmac("sha256", config.SESSION_SIGNING_KEY).update(data).digest("base64url");
}

export function issueSession(origin: string, now: number): string {
  const payload: SessionPayload = {
    sid: randomUUID(),
    origin,
    exp: now + config.SESSION_TTL_SECONDS,
  };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${sign(body)}`;
}

export function verifySession(token: string, origin: string, now: number): SessionPayload | null {
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;

  const expected = sign(body);
  // Comparación en tiempo constante para no filtrar info por timing.
  if (sig.length !== expected.length) return null;
  if (!timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;

  let payload: SessionPayload;
  try {
    payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return null;
  }

  if (payload.exp < now) return null;
  if (payload.origin !== origin) return null;
  return payload;
}
