import "next-auth";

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
    role?: string;
  }
}
