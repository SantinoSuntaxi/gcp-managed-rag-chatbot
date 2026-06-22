import { describe, it, expect } from "vitest";
import { parseFrontMatter, mdToSafeHtml, splitByHeadings, slugify } from "../src/lib/markdown";

describe("markdown", () => {
  it("parseFrontMatter extrae meta y separa el body", () => {
    const { meta, body } = parseFrontMatter("---\ntitle: Hola\ncategory: faq\n---\n# Cuerpo\ntexto");
    expect(meta.title).toBe("Hola");
    expect(meta.category).toBe("faq");
    expect(body).toContain("# Cuerpo");
    expect(body).not.toContain("title:");
  });

  it("sin front-matter devuelve meta vacío y body intacto", () => {
    const { meta, body } = parseFrontMatter("# Solo cuerpo");
    expect(Object.keys(meta).length).toBe(0);
    expect(body).toBe("# Solo cuerpo");
  });

  it("mdToSafeHtml convierte encabezados/listas y SANITIZA scripts (XSS)", () => {
    const html = mdToSafeHtml("# Título\n\n- a\n- b\n\n<script>alert(1)</script>");
    expect(html).toContain("<h1>");
    expect(html).toContain("<li>");
    expect(html).not.toContain("<script>");
  });

  it("splitByHeadings('h2') produce un documento por H2 (con preámbulo en el primero)", () => {
    const long = "x".repeat(120);
    const html = `<h1>Doc</h1><p>intro</p><h2>Uno</h2><p>${long}</p><h2>Dos</h2><p>${long}</p>`;
    const secs = splitByHeadings(html, "h2", "fallback");
    expect(secs.length).toBe(2);
    expect(secs[0].title).toBe("Uno");
    expect(secs[1].title).toBe("Dos");
    expect(secs[0].html).toContain("intro"); // el preámbulo se conserva
  });

  it("modo 'none' devuelve un solo documento con el título de respaldo", () => {
    const secs = splitByHeadings("<h2>x</h2><p>y</p>", "none", "fb");
    expect(secs.length).toBe(1);
    expect(secs[0].title).toBe("fb");
  });

  it("slugify normaliza acentos y caracteres especiales", () => {
    expect(slugify("Categoría Promoción")).toBe("categoria-promocion");
    expect(slugify("  ¡Hola, Mundo!  ")).toBe("hola-mundo");
  });
});
