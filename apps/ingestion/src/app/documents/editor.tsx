"use client";

import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { publishDocument } from "@/lib/actions/documents";

export function Editor() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [category, setCategory] = useState("planes");
  const [status, setStatus] = useState("");

  const editor = useEditor({
    extensions: [StarterKit],
    content: "<p>Escribe aquí el contenido del producto o procedimiento…</p>",
    immediatelyRender: false,
  });

  async function publish() {
    if (!editor) return;
    setStatus("Publicando…");
    const res = await publishDocument({ slug, title, category, html: editor.getHTML() });
    if (res.ok) {
      setStatus(`Publicado en ${res.gcsPath} ✔ (sincronizando con el bot…)`);
      router.refresh(); // recarga la lista del bucket para ver el cambio
    } else {
      setStatus(`Error: ${res.error}`);
    }
  }

  return (
    <div style={{ display: "grid", gap: 8 }}>
      <input placeholder="Título" value={title} onChange={(e) => setTitle(e.target.value)} />
      <input placeholder="slug-del-doc" value={slug} onChange={(e) => setSlug(e.target.value)} />
      <input placeholder="categoría" value={category} onChange={(e) => setCategory(e.target.value)} />
      <div style={{ border: "1px solid #ccc", padding: "0.5rem", minHeight: 120 }}>
        <EditorContent editor={editor} />
      </div>
      <button onClick={publish} style={{ width: 160 }}>
        Publicar
      </button>
      {status && <p>{status}</p>}
    </div>
  );
}
