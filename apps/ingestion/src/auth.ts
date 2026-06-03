import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { authConfig } from "./auth.config";
import { db, USERS } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import type { UserDoc } from "@/lib/roles";

// Runtime Node: aquí sí se usa Firestore + bcrypt (no compatible con edge).
// El usuario se guarda en la colección `users` con el email como ID (unicidad gratis).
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
  events: {
    // "qué hicieron cuando ingresan": registra cada login exitoso.
    async signIn({ user }) {
      await recordAudit({ userId: user.id, action: "LOGIN", target: user.email ?? undefined });
    },
  },
});
