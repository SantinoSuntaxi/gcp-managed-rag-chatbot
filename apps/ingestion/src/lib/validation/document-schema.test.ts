import { describe, it, expect } from "vitest";
import { validateDocument } from "./document-schema";

const valid = {
  slug: "plan-hogar-100",
  title: "Plan Hogar 100",
  category: "productos",
  html: "<h1>Plan</h1><p>contenido</p>",
  currency: "USD",
};

describe("validateDocument", () => {
  it("acepta un documento válido", () => {
    expect(validateDocument(valid).ok).toBe(true);
  });

  it("reporta TODOS los errores a la vez (slug + title + html), no solo el primero", () => {
    const r = validateDocument({ slug: "Mal Slug", title: "", category: "productos", html: "" });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.fieldErrors.slug?.length).toBeGreaterThan(0);
      expect(r.fieldErrors.title?.length).toBeGreaterThan(0);
      expect(r.fieldErrors.html?.length).toBeGreaterThan(0);
    }
  });

  it("acepta categoría personalizada válida y rechaza la inválida", () => {
    expect(validateDocument({ ...valid, category: "mi-categoria" }).ok).toBe(true);
    const bad = validateDocument({ ...valid, category: "Mi Categoría" });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.fieldErrors.category?.length).toBeGreaterThan(0);
  });

  it("marca el precio no numérico en el campo price", () => {
    const r = validateDocument({ ...valid, price: "abc" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.fieldErrors.price?.length).toBeGreaterThan(0);
  });

  it("acepta precio numérico y precio vacío", () => {
    expect(validateDocument({ ...valid, price: "35.00" }).ok).toBe(true);
    expect(validateDocument({ ...valid, price: "" }).ok).toBe(true);
  });

  it("rechaza vigencia incoherente (válido hasta anterior a válido desde)", () => {
    const r = validateDocument({ ...valid, valid_from: "2026-12-31", valid_until: "2026-01-01" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.fieldErrors.valid_until?.length).toBeGreaterThan(0);
  });

  it("acepta vigencia coherente y vigencia ausente", () => {
    expect(validateDocument({ ...valid, valid_from: "2026-01-01", valid_until: "2026-12-31" }).ok).toBe(true);
    expect(validateDocument(valid).ok).toBe(true);
  });
});
