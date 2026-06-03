import { describe, it, expect } from "vitest";
import { classifyEvent, documentIdFor, metaPathFor, buildJsonlLine } from "../src/import.js";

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
});
