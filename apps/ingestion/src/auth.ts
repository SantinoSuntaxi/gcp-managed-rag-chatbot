import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { authConfig } from "./auth.config";
import { db, USERS } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import type { UserDoc } from "@/lib/roles";

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  session: { strategy: "jwt" },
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
        // Primera vez: viene del authorize — intentamos tomar el rol del objeto user
        const customRole = (user as Record<string, unknown>).role as string | undefined;
        if (customRole) token.role = customRole;
      }

      // Fallback: si el rol sigue sin estar en el token, lo buscamos en Firestore.
      // Esto cubre el caso en que next-auth no propagó el campo custom.
      if (!token.role && token.email) {
        try {
          const snap = await db.collection(USERS).doc(token.email as string).get();
          if (snap.exists) {
            const data = snap.data() as UserDoc;
            token.role = data.role;
          }
        } catch {
          // Si Firestore falla, el token sigue sin rol pero la sesión no muere.
        }
      }

      return token;
    },

    session({ session, token }) {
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
