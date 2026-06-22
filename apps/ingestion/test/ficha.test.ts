import { describe, it, expect } from "vitest";
import { buildFichaHtml, injectFicha, stripFicha } from "../src/lib/ficha";
import type { DocumentMeta } from "../src/lib/gcs";

const base: DocumentMeta = { slug: "x", title: "X", category: "productos" };

describe("ficha", () => {
  it("incluye los campos con valor (precio, vigencia, etiquetas)", () => {
    const f = buildFichaHtml({ ...base, price: 35, currency: "USD", valid_from: "2026-07-01", valid_until: "2026-12-31", tags: ["a", "b"] });
    expect(f).toContain('data-ficha="auto"');
    expect(f).toContain("35 USD");
    expect(f).toContain("desde 2026-07-01 hasta 2026-12-31");
    expect(f).toContain("a, b");
  });

  it("sin datos de valor (solo categoría) devuelve cadena vacía", () => {
    expect(buildFichaHtml(base)).toBe("");
  });

  it("vigencia parcial: solo desde / solo hasta", () => {
    expect(buildFichaHtml({ ...base, valid_from: "2026-07-01" })).toContain("desde 2026-07-01");
    expect(buildFichaHtml({ ...base, valid_until: "2026-12-31" })).toContain("hasta 2026-12-31");
  });

  it("idempotente: injectFicha dos veces deja UNA sola ficha", () => {
    const once = injectFicha("<h1>T</h1>", { ...base, price: 10 });
    const twice = injectFicha(once, { ...base, price: 10 });
    expect((twice.match(/data-ficha="auto"/g) ?? []).length).toBe(1);
  });

  it("re-publicar con precio nuevo reemplaza el viejo", () => {
    const v1 = injectFicha("<h1>T</h1>", { ...base, price: 10 });
    const v2 = injectFicha(v1, { ...base, price: 20 });
    expect(v2).toContain("20 USD");
    expect(v2).not.toContain("10 USD");
  });

  it("antepone la ficha antes del contenido (mejor chunking)", () => {
    const r = injectFicha("<h1>Título</h1>", { ...base, price: 5 });
    expect(r.indexOf("data-ficha")).toBeLessThan(r.indexOf("<h1>Título</h1>"));
  });

  it("stripFicha quita la ficha y conserva el contenido del autor", () => {
    const withFicha = injectFicha("<h1>T</h1><p>cuerpo</p>", { ...base, price: 5 });
    const stripped = stripFicha(withFicha);
    expect(stripped).not.toContain("data-ficha");
    expect(stripped).toContain("<h1>T</h1>");
    expect(stripped).toContain("<p>cuerpo</p>");
  });

  it("stripFicha sobre html sin ficha es no-op", () => {
    expect(stripFicha("<h1>T</h1>")).toBe("<h1>T</h1>");
  });

  it("escapa HTML en los valores (defensa)", () => {
    const f = buildFichaHtml({ ...base, tags: ["<script>"] });
    expect(f).not.toContain("<script>");
    expect(f).toContain("&lt;script&gt;");
  });
});
