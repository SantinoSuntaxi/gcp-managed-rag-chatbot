import { describe, it, expect } from "vitest";
import { classifyEvent, documentIdFor, metaPathFor, buildJsonlLine, sanitizeStructData } from "../src/import.js";

const PREFIX = "content/";

describe("classifyEvent", () => {
  it("importa un .html bajo el prefijo", () => {
    expect(classifyEvent("content/planes/fibra.html", "finalized", PREFIX)).toEqual({ action: "import" });
  });

  it("purga un .html eliminado", () => {
    expect(classifyEvent("content/planes/fibra.html", "deleted", PREFIX)).toEqual({ action: "purge" });
  });

  it("ignora los .meta.json (no se indexan como contenido)", () => {
    const r = classifyEvent("content/planes/fibra.meta.json", "finalized", PREFIX);
    expect(r.action).toBe("skip");
  });

  it("ignora imágenes y otros archivos", () => {
    expect(classifyEvent("images/abc.png", "finalized", PREFIX).action).toBe("skip");
    expect(classifyEvent("content/planes/foto.jpg", "finalized", PREFIX).action).toBe("skip");
  });

  it("ignora objetos fuera del prefijo", () => {
    expect(classifyEvent("import/xyz.jsonl", "finalized", PREFIX).action).toBe("skip");
  });
});

describe("documentIdFor", () => {
  it("es determinista (idempotencia)", () => {
    expect(documentIdFor("content/a.html")).toBe(documentIdFor("content/a.html"));
    expect(documentIdFor("content/a.html")).not.toBe(documentIdFor("content/b.html"));
  });
});

describe("metaPathFor", () => {
  it("deriva el .meta.json hermano del .html", () => {
    expect(metaPathFor("content/planes/fibra.html")).toBe("content/planes/fibra.meta.json");
  });
});

describe("buildJsonlLine", () => {
  it("construye el JSONL con id, structData y content.uri", () => {
    const line = buildJsonlLine("doc1", "gs://bk/content/planes/fibra.html", {
      title: "Fibra 100",
      category: "planes-internet",
      price: 35,
      valid_until: "2026-12-31",
    });
    const parsed = JSON.parse(line);
    expect(parsed.id).toBe("doc1");
    expect(parsed.structData.title).toBe("Fibra 100");
    expect(parsed.structData.price).toBe(35);
    expect(parsed.content).toEqual({ mimeType: "text/html", uri: "gs://bk/content/planes/fibra.html" });
  });

  it("filtra structData a la allow-list (KBSYNC-1: descarta claves no permitidas)", () => {
    const line = buildJsonlLine("doc1", "gs://bk/content/x.html", {
      title: "Plan",
      price: 35,
      __proto__hack: "x",
      huge: "y".repeat(5000),
      evilHtml: "<script>alert(1)</script>",
    } as Record<string, unknown>);
    const parsed = JSON.parse(line);
    expect(parsed.structData.title).toBe("Plan");
    expect(parsed.structData.price).toBe(35);
    expect(parsed.structData.evilHtml).toBeUndefined(); // clave fuera de la allow-list
    expect(parsed.structData.huge).toBeUndefined();
  });
});

describe("sanitizeStructData (KBSYNC-1)", () => {
  it("conserva solo claves permitidas y acota tipos/tamaños", () => {
    const out = sanitizeStructData({
      slug: "fibra",
      title: "x".repeat(5000),
      price: 35,
      currency: "USD",
      tags: ["a", 1, "b", { x: 1 }],
      bogus: "no",
      nested: { a: 1 },
    } as Record<string, unknown>);
    expect(Object.keys(out).sort()).toEqual(["currency", "price", "slug", "tags", "title"]);
    expect((out.title as string).length).toBe(2000); // string acotado
    expect(out.tags).toEqual(["a", "b"]); // solo strings del array
    expect(out.bogus).toBeUndefined();
    expect(out.nested).toBeUndefined();
  });

  it("ignora números no finitos y valores null/undefined", () => {
    const out = sanitizeStructData({ price: Infinity, slug: null, title: undefined } as Record<string, unknown>);
    expect(out).toEqual({});
  });
});
