import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { authConfig } from "./auth.config";
import { db, USERS } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import { revalidateToken } from "@/lib/auth-revalidate";
import type { UserDoc } from "@/lib/roles";

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  // AUTHZ-2: sesión corta para una herramienta interna (8 h), con rotación cada 30 min.
  // Acota la ventana de una cookie robada o de un usuario revocado.
  session: { strategy: "jwt", maxAge: 60 * 60 * 8, updateAge: 60 * 30 },
  providers: [
    Credentials({
      credentials: { email: {}, password: {} },
      authorize: async (creds) => {
        const email = String(creds?.email ?? "").toLowerCase().trim();
        const password = String(creds?.password ?? "");
        if (!email || !password) return null;

        const snap = await db.collection(USERS).doc(email).get();
        if (!snap.exists) return null;
        const user = snap.data() as UserDoc;
        if (!user.active) return null;
        if (!(await bcrypt.compare(password, user.passwordHash))) return null;

        return { id: email, email: user.email, name: user.name, role: user.role };
      },
    }),
  ],
  callbacks: {
    // jwt y session van aquí (Node runtime) para poder leer Firestore como fallback.
    // next-auth v5 beta a veces no transfiere campos custom desde `authorize` al callback;
    // si el rol no está en el token, lo buscamos directamente en Firestore.
    async jwt({ token, user }) {
      if (user) {
        // Login fresco: authorize() ya verificó `active`. Tomamos el rol del objeto user.
        const customRole = (user as Record<string, unknown>).role as string | undefined;
        if (customRole) token.role = customRole;
        return token;
      }

      // AUTHZ-1: en cada petición posterior se revalida contra Firestore (rol + active),
      // para que desactivar/degradar a un usuario surta efecto sin esperar a que expire el
      // token. Si Firestore falla, revalidateToken conserva el token (fail-open ante infra).
      return revalidateToken(token, async (email) => {
        const snap = await db.collection(USERS).doc(email).get();
        if (!snap.exists) return null;
        const data = snap.data() as UserDoc;
        return { role: data.role, active: data.active };
      });
    },

    session({ session, token }) {
      // AUTHZ-1: si el usuario fue revocado/desactivado, se devuelve una sesión SIN usuario,
      // lo que hace que el middleware (authorized: !!auth.user) y auth() lo traten como no
      // autenticado → logout efectivo.
      if ((token as Record<string, unknown>).revoked) {
        return { ...session, user: undefined } as unknown as typeof session;
      }
      if (session.user) {
        session.user.role = token.role as "EDITOR" | "ADMIN" | undefined;
      }
      return session;
    },
  },
  events: {
    async signIn({ user }) {
      await recordAudit({ userId: user.id, action: "LOGIN", target: user.email ?? undefined });
    },
  },
});
