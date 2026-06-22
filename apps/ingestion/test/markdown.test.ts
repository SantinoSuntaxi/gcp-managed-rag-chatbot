import { describe, it, expect } from "vitest";
import { parseFrontMatter, mdToSafeHtml, sanitizeEditorHtml, splitByHeadings, slugify } from "../src/lib/markdown";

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

describe("sanitizeEditorHtml (XSS-1 — frontera de confianza del servidor)", () => {
  it("elimina <script>, manejadores on*= y href javascript:", () => {
    const dirty =
      '<p>ok</p><script>alert(1)</script><img src=x onerror="alert(1)"><a href="javascript:alert(1)">x</a>';
    const safe = sanitizeEditorHtml(dirty);
    expect(safe).toContain("<p>ok</p>");
    expect(safe).not.toContain("<script");
    expect(safe).not.toContain("onerror");
    expect(safe).not.toContain("javascript:");
  });

  it("conserva el formato legítimo del editor (encabezados, listas, tablas, negritas)", () => {
    const html =
      "<h2>Plan</h2><p><strong>Precio</strong></p><ul><li>a</li></ul><table><tr><td>1</td></tr></table>";
    const safe = sanitizeEditorHtml(html);
    expect(safe).toContain("<h2>Plan</h2>");
    expect(safe).toContain("<strong>Precio</strong>");
    expect(safe).toContain("<li>a</li>");
    expect(safe).toContain("<td>1</td>");
  });

  it("permite <img> http/https del proxy pero NO data: (SVG/HTML embebido)", () => {
    const proxied = sanitizeEditorHtml('<img src="https://app/api/images/images/x.png" alt="ok">');
    expect(proxied).toContain("<img");
    expect(proxied).toContain("https://app/api/images/images/x.png");

    const dataUri = sanitizeEditorHtml('<img src="data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=">');
    expect(dataUri).not.toContain("data:");
  });

  it("un payload puramente malicioso queda vacío (publishDocument lo rechaza)", () => {
    expect(sanitizeEditorHtml("<script>alert(1)</script>")).toBe("");
  });
});
