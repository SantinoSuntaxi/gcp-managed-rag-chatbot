import type { NextAuthConfig } from "next-auth";

// Config "edge-safe": sin Prisma ni bcrypt, para que el middleware corra en edge.
// La verificación de credenciales vive en auth.ts (runtime Node). Patrón oficial
// de Auth.js v5 con Prisma. Ver ADR-0007.
export const authConfig = {
  trustHost: true,
  pages: { signIn: "/login" },
  providers: [],
  callbacks: {
    // Controla qué rutas requieren sesión. /login y /api/auth son públicas.
    authorized({ auth, request }) {
      const { pathname } = request.nextUrl;
      if (pathname.startsWith("/login") || pathname.startsWith("/api/auth")) return true;
      return !!auth?.user;
    },
    jwt({ token, user }) {
      if (user) token.role = (user as { role?: string }).role;
      return token;
    },
    session({ session, token }) {
      if (session.user) session.user.role = token.role as "EDITOR" | "ADMIN";
      return session;
    },
  },
} satisfies NextAuthConfig;
