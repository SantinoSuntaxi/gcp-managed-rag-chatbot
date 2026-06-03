import type { NextAuthConfig } from "next-auth";

// Config "edge-safe": sin Firestore ni bcrypt, para que el middleware corra en edge.
// SOLO contiene el callback `authorized` (control de rutas protegidas).
// Los callbacks jwt/session viven en auth.ts (runtime Node, puede usar Firestore).
export const authConfig = {
  trustHost: true,
  pages: { signIn: "/login" },
  providers: [],
  callbacks: {
    authorized({ auth, request }) {
      const { pathname } = request.nextUrl;
      if (pathname.startsWith("/login") || pathname.startsWith("/api/auth")) return true;
      return !!auth?.user;
    },
  },
} satisfies NextAuthConfig;
