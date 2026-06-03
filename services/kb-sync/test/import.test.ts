import { describe, it, expect, vi } from "vitest";
import { syncEvent, documentIdFor, type VertexImporter } from "../src/import.js";

describe("kb-sync import", () => {
  it("documentId es determinista (idempotencia)", () => {
    expect(documentIdFor("content/planes/fibra.html")).toBe(documentIdFor("content/planes/fibra.html"));
    expect(documentIdFor("content/a.html")).not.toBe(documentIdFor("content/b.html"));
  });

  it("finalized -> importDocument con gsUri correcto", async () => {
    const importer: VertexImporter = { importDocument: vi.fn(), purgeDocument: vi.fn() };
    const r = await syncEvent({ bucket: "kb", name: "content/x.html", kind: "finalized" }, importer);
    expect(r.action).toBe("imported");
    expect(importer.importDocument).toHaveBeenCalledWith(r.docId, "gs://kb/content/x.html");
  });

  it("deleted -> purgeDocument", async () => {
    const importer: VertexImporter = { importDocument: vi.fn(), purgeDocument: vi.fn() };
    const r = await syncEvent({ bucket: "kb", name: "content/x.html", kind: "deleted" }, importer);
    expect(r.action).toBe("purged");
    expect(importer.purgeDocument).toHaveBeenCalledWith(r.docId);
  });
});
