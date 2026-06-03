import "next-auth";

// Añade el rol a la sesión y al usuario para tipado en toda la app.
declare module "next-auth" {
  interface User {
    role?: "EDITOR" | "ADMIN";
  }
  interface Session {
    user: {
      id?: string;
      name?: string | null;
      email?: string | null;
      role?: "EDITOR" | "ADMIN";
    };
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    role?: "EDITOR" | "ADMIN";
  }
}
