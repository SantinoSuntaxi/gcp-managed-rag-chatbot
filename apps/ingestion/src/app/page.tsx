"use client";

import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useState } from "react";

// Editor de conocimiento. Al publicar, envía el HTML a /api/content, que lo
// guarda en GCS y dispara la sincronización con Vertex AI Search (ADR-0003).
// Esqueleto de Fase 2 (T-201/T-202): falta auth, lista de docs y validación rica.
export default function IngestionPage() {
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [category, setCategory] = useState("planes");
  const [status, setStatus] = useState<string>("");

  const editor = useEditor({
    extensions: [StarterKit],
    content: "<p>Escribe aquí el contenido del producto o procedimiento…</p>",
    immediatelyRender: false,
  });

  async function publish() {
    if (!editor) return;
    setStatus("Publicando…");
    const res = await fetch("/api/content", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ slug, title, category, html: editor.getHTML() }),
    });
    setStatus(res.ok ? "Publicado ✔ (sincronizando con el bot…)" : "Error al publicar");
  }

  return (
    <main style={{ maxWidth: 800, margin: "2rem auto", fontFamily: "system-ui" }}>
      <h1>Ingesta de conocimiento</h1>
      <input placeholder="Título" value={title} onChange={(e) => setTitle(e.target.value)} />
      <input placeholder="slug-del-doc" value={slug} onChange={(e) => setSlug(e.target.value)} />
      <input placeholder="categoría" value={category} onChange={(e) => setCategory(e.target.value)} />
      <div style={{ border: "1px solid #ccc", padding: "0.5rem", marginTop: "1rem" }}>
        <EditorContent editor={editor} />
      </div>
      <button onClick={publish} style={{ marginTop: "1rem" }}>
        Publicar
      </button>
      <p>{status}</p>
    </main>
  );
}
