import type { Role } from "@/lib/roles";

// AUTHZ-1: lógica PURA (sin Firestore ni next-auth) de revalidación del JWT en cada
// petición. La sesión es JWT stateless; sin esto, desactivar o degradar a un usuario en
// Firestore no surte efecto hasta que el token expira (hasta maxAge). Aquí se sincroniza
// el rol y se marca `revoked` si el usuario ya no existe o no está activo, para forzar el
// logout en el callback `session`. Aislada así para poder testearla sin levantar next-auth.

export interface RevalidatableToken {
  email?: unknown;
  role?: unknown;
  revoked?: boolean;
}

export interface ActiveUser {
  role: Role;
  active: boolean;
}

// `lookup` devuelve el usuario de Firestore (o null si no existe). Si lanza (Firestore
// caído), NO se revoca: se conserva el token para no tumbar la app por un fallo de infra.
// Genérico para preservar el tipo concreto del token (p.ej. JWT de next-auth).
export async function revalidateToken<T extends RevalidatableToken>(
  token: T,
  lookup: (email: string) => Promise<ActiveUser | null>,
): Promise<T> {
  const email = typeof token.email === "string" ? token.email : null;
  if (!email) return token;

  try {
    const user = await lookup(email);
    if (!user || !user.active) {
      return { ...token, revoked: true } as T;
    }
    return { ...token, role: user.role, revoked: false } as T;
  } catch {
    // Fallo de Firestore: conservar el token tal cual (fail-open ante infra, no ante authz).
    return token;
  }
}
