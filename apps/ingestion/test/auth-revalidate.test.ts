import { describe, it, expect } from "vitest";
import { revalidateToken } from "../src/lib/auth-revalidate";

describe("revalidateToken (AUTHZ-1)", () => {
  it("sincroniza el rol del usuario activo y no lo revoca", async () => {
    const out = await revalidateToken({ email: "a@x.com", role: "EDITOR" }, async () => ({
      role: "ADMIN",
      active: true,
    }));
    expect(out.role).toBe("ADMIN"); // degradación/elevación se refleja al instante
    expect(out.revoked).toBe(false);
  });

  it("revoca si el usuario está desactivado", async () => {
    const out = await revalidateToken({ email: "a@x.com", role: "ADMIN" }, async () => ({
      role: "ADMIN",
      active: false,
    }));
    expect(out.revoked).toBe(true);
  });

  it("revoca si el usuario ya no existe", async () => {
    const out = await revalidateToken({ email: "a@x.com", role: "ADMIN" }, async () => null);
    expect(out.revoked).toBe(true);
  });

  it("ante fallo de Firestore conserva el token (fail-open por infra, no por authz)", async () => {
    const token = { email: "a@x.com", role: "ADMIN" };
    const out = await revalidateToken(token, async () => {
      throw new Error("firestore caído");
    });
    expect(out.revoked).toBeUndefined();
    expect(out.role).toBe("ADMIN");
  });

  it("sin email no toca el token", async () => {
    const out = await revalidateToken({ role: "EDITOR" }, async () => {
      throw new Error("no debería llamarse");
    });
    expect(out.role).toBe("EDITOR");
  });
});
