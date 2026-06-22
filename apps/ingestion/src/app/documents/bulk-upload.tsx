"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CATEGORIES } from "@/lib/categories";
import { publishMarkdown, checkIndexed, type BulkItem } from "@/lib/actions/documents";

type Mode = "none" | "h1" | "h2";
type ItemState = BulkItem & { status: "indexing" | "indexed" | "saved" };

export function BulkUpload() {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [category, setCategory] = useState("general");
  const [mode, setMode] = useState<Mode>("h2");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [items, setItems] = useState<ItemState[]>([]);

  async function publish() {
    if (!file) { setError("Selecciona un archivo .md"); return; }
    setError("");
    setBusy(true);
    setItems([]);
    try {
      const markdown = await file.text();
      const baseSlug = file.name.replace(/\.md$/i, "");
      const res = await publishMarkdown({ markdown, category, mode, baseSlug });
      if (!res.ok) { setError(res.error); return; }
      setItems(res.items.map((it) => ({ ...it, status: "indexing" })));
      router.refresh();
      res.items.forEach((it) => void waitItem(it));
    } finally {
      setBusy(false);
    }
  }

  async function waitItem(it: BulkItem) {
    for (let i = 0; i < 40; i++) {
      const r = await checkIndexed(it.category, it.slug, it.publishedAt);
      if (r.ok && r.indexed === null) { update(it.slug, "saved"); return; }
      if (r.ok && r.indexed) { update(it.slug, "indexed"); return; }
      await new Promise((resolve) => setTimeout(resolve, 6000));
    }
    update(it.slug, "saved");
  }

  function update(slug: string, status: ItemState["status"]) {
    setItems((prev) => prev.map((x) => (x.slug === slug ? { ...x, status } : x)));
  }

  return (
    <div className="card">
      <div className="card-header">
        <span className="card-title">Carga masiva (Markdown)</span>
      </div>
      <div className="card-body bulk-body">
        <p className="hint">
          Sube un <strong>.md</strong> grande (hasta 2 MB). Lo convertimos a HTML seguro y lo
          indexamos. Divídelo por secciones para mejor calidad del chatbot.
        </p>

        <div className="meta-field">
          <label className="label">Archivo Markdown</label>
          <input
            type="file"
            accept=".md,text/markdown"
            className="input"
            onChange={(e) => { setFile(e.target.files?.[0] ?? null); setError(""); }}
          />
        </div>

        <div className="meta-field">
          <label className="label" htmlFor="bulk-cat">Categoría</label>
          <select id="bulk-cat" className="select" value={category} onChange={(e) => setCategory(e.target.value)}>
            {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
          <p className="hint">Si el archivo trae front-matter con <code>category:</code>, ese gana.</p>
        </div>

        <div className="meta-field">
          <label className="label">Cómo organizarlo</label>
          <div className="bulk-modes">
            <label className="bulk-mode"><input type="radio" name="mode" checked={mode === "h2"} onChange={() => setMode("h2")} /> Dividir por subtítulos (H2) — recomendado</label>
            <label className="bulk-mode"><input type="radio" name="mode" checked={mode === "h1"} onChange={() => setMode("h1")} /> Dividir por títulos (H1)</label>
            <label className="bulk-mode"><input type="radio" name="mode" checked={mode === "none"} onChange={() => setMode("none")} /> Un solo documento</label>
          </div>
        </div>

        {error && <p className="field-error">{error}</p>}

        <button className="btn btn-primary" disabled={busy || !file} onClick={publish}>
          {busy ? "Subiendo…" : "Subir e indexar"}
        </button>

        {items.length > 0 && (
          <div className="bulk-progress">
            <p className="label">{items.length} documento(s)</p>
            <ul>
              {items.map((it) => (
                <li key={it.slug} className="bulk-progress-item">
                  <span
                    className="state-pill"
                    data-state={it.status === "indexed" ? "indexado" : it.status === "saved" ? "guardado" : "indexando"}
                  >
                    <span className="state-dot" />
                    <span>{it.title}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
