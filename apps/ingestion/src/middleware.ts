import NextAuth from "next-auth";
import { authConfig } from "./auth.config";

// El middleware usa solo la config edge-safe; redirige a /login si no hay sesión
// (vía el callback `authorized`).
export default NextAuth(authConfig).auth;

export const config = {
  matcher: ["/((?!api/auth|_next/static|_next/image|favicon.ico).*)"],
};
