"use client";

import "./editor.css";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Underline from "@tiptap/extension-underline";
import Link from "@tiptap/extension-link";
import Image from "@tiptap/extension-image";
import Table from "@tiptap/extension-table";
import TableRow from "@tiptap/extension-table-row";
import TableCell from "@tiptap/extension-table-cell";
import TableHeader from "@tiptap/extension-table-header";
import CharacterCount from "@tiptap/extension-character-count";
import { useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { Toolbar } from "./toolbar";
import { TEMPLATES, CATEGORIES, EMPTY_META, type DocMeta } from "./templates";
import { publishDocument, loadDocument } from "@/lib/actions/documents";
import type { DocumentEntry } from "@/lib/gcs";

interface Props {
  initialDoc?: DocumentEntry | null; // si viene de "Editar", precarga el doc
}

type Status = "idle" | "loading" | "saving" | "saved" | "error";

export function DocumentEditor({ initialDoc }: Props) {
  const router = useRouter();
  const [meta, setMeta] = useState<DocMeta>({
    ...EMPTY_META,
    slug: initialDoc?.slug ?? "",
    title: initialDoc?.title ?? "",
    category: initialDoc?.category ?? "planes-internet",
    product: initialDoc?.product ?? "",
    tags: initialDoc?.tags?.join(", ") ?? "",
    price: initialDoc?.price ? String(initialDoc.price) : "",
    currency: initialDoc?.currency ?? "USD",
    valid_from: initialDoc?.valid_from ?? "",
    valid_until: initialDoc?.valid_until ?? "",
  });
  const [status, setStatus] = useState<Status>("idle");
  const [statusMsg, setStatusMsg] = useState("");
  const [showPreview, setShowPreview] = useState(false);
  const [previewHtml, setPreviewHtml] = useState("");
  const [selectedTemplate, setSelectedTemplate] = useState("libre");

  const editor = useEditor({
    extensions: [
      StarterKit,
      Underline,
      Link.configure({ openOnClick: false }),
      Image.configure({ allowBase64: false }),
      Table.configure({ resizable: true }),
      TableRow,
      TableCell,
      TableHeader,
      CharacterCount,
    ],
    content: initialDoc ? "<p>Cargando...</p>" : TEMPLATES.libre.html,
    immediatelyRender: false,
    onCreate: async ({ editor: e }) => {
      if (initialDoc) {
        const res = await loadDocument(initialDoc.category, initialDoc.slug);
        if (res.ok) e.commands.setContent(res.html);
      }
    },
  });

  // Aplica una plantilla al editor
  function applyTemplate(key: string) {
    const tpl = TEMPLATES[key];
    if (!tpl || !editor) return;
    editor.commands.setContent(tpl.html);
    setSelectedTemplate(key);
    setMeta((m) => ({
      ...m,
      category: tpl.defaultMeta.category ?? m.category,
    }));
  }

  // Sube imagen a GCS y la inserta en el editor
  const handleImageUpload = useCallback(async (file: File) => {
    if (!editor) return;
    setStatus("loading");
    setStatusMsg("Subiendo imagen...");
    const form = new FormData();
    form.append("file", file);
    const res = await fetch("/api/upload-image", { method: "POST", body: form });
    if (!res.ok) {
      setStatus("error");
      setStatusMsg("Error al subir imagen");
      return;
    }
    const { url } = await res.json() as { url: string };
    editor.chain().focus().setImage({ src: url, alt: file.name }).run();
    setStatus("idle");
    setStatusMsg("");
  }, [editor]);

  async function publish() {
    if (!editor) return;
    if (!meta.slug || !meta.title) {
      setStatus("error");
      setStatusMsg("El slug y el título son obligatorios");
      return;
    }
    setStatus("saving");
    setStatusMsg("Publicando en el bucket...");
    const res = await publishDocument({ ...meta, html: editor.getHTML() });
    if (res.ok) {
      setStatus("saved");
      setStatusMsg(`✓ Guardado en ${res.gcsPath}`);
      router.refresh();
    } else {
      setStatus("error");
      setStatusMsg(`Error: ${res.error}`);
    }
  }

  async function openPreview() {
    if (!editor) return;
    // Usa el HTML actual del editor (borrador), no el del bucket
    setPreviewHtml(editor.getHTML());
    setShowPreview(true);
  }

  const wordCount = editor?.storage.characterCount?.words() ?? 0;
  const charCount = editor?.storage.characterCount?.characters() ?? 0;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>

      {/* Selector de plantilla */}
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <label style={{ fontSize: 13, fontWeight: 600, color: "#495057" }}>Plantilla:</label>
        {Object.entries(TEMPLATES).map(([key, tpl]) => (
          <button
            key={key}
            type="button"
            onClick={() => applyTemplate(key)}
            style={{
              padding: "4px 10px",
              borderRadius: 20,
              border: `1px solid ${selectedTemplate === key ? "#0070f3" : "#dee2e6"}`,
              background: selectedTemplate === key ? "#e8f0fe" : "#fff",
              color: selectedTemplate === key ? "#0070f3" : "#495057",
              fontSize: 12,
              cursor: "pointer",
              fontWeight: selectedTemplate === key ? 600 : 400,
            }}
          >
            {tpl.label}
          </button>
        ))}
      </div>

      {/* Formulario de metadata */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <label style={labelStyle}>Título *</label>
          <input
            style={inputStyle}
            placeholder="Plan Fibra 100 Mbps"
            value={meta.title}
            onChange={(e) => setMeta({ ...meta, title: e.target.value })}
          />
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <label style={labelStyle}>Slug * (ID único, sin espacios)</label>
          <input
            style={inputStyle}
            placeholder="fibra-100-julio-2026"
            value={meta.slug}
            onChange={(e) => setMeta({ ...meta, slug: e.target.value.toLowerCase().replace(/\s+/g, "-") })}
          />
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <label style={labelStyle}>Categoría *</label>
          <select
            style={inputStyle}
            value={meta.category}
            onChange={(e) => setMeta({ ...meta, category: e.target.value })}
          >
            {CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>{c.label}</option>
            ))}
          </select>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <label style={labelStyle}>Producto (opcional)</label>
          <input
            style={inputStyle}
            placeholder="internet / tv / telefonia"
            value={meta.product}
            onChange={(e) => setMeta({ ...meta, product: e.target.value })}
          />
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <label style={labelStyle}>Precio (opcional)</label>
          <div style={{ display: "flex", gap: 6 }}>
            <input
              style={{ ...inputStyle, flex: 1 }}
              type="number"
              placeholder="35.00"
              value={meta.price}
              onChange={(e) => setMeta({ ...meta, price: e.target.value })}
            />
            <select
              style={{ ...inputStyle, width: 80 }}
              value={meta.currency}
              onChange={(e) => setMeta({ ...meta, currency: e.target.value })}
            >
              <option value="USD">USD</option>
            </select>
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <label style={labelStyle}>Tags (separados por coma)</label>
          <input
            style={inputStyle}
            placeholder="fibra, hogar, 100mbps"
            value={meta.tags}
            onChange={(e) => setMeta({ ...meta, tags: e.target.value })}
          />
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <label style={labelStyle}>Válido desde</label>
          <input
            style={inputStyle}
            type="date"
            value={meta.valid_from}
            onChange={(e) => setMeta({ ...meta, valid_from: e.target.value })}
          />
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <label style={labelStyle}>Válido hasta</label>
          <input
            style={inputStyle}
            type="date"
            value={meta.valid_until}
            onChange={(e) => setMeta({ ...meta, valid_until: e.target.value })}
          />
        </div>
      </div>

      {/* Editor TipTap con toolbar */}
      {editor && (
        <Toolbar editor={editor} onImageUpload={handleImageUpload} />
      )}
      <div className="editor-area">
        <EditorContent editor={editor} />
      </div>

      {/* Footer: contador + acciones */}
      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <span style={{ fontSize: 12, color: "#868e96" }}>
          {wordCount} palabras · {charCount} caracteres
        </span>
        <div style={{ marginLeft: "auto", display: "flex", gap: 8, alignItems: "center" }}>
          <button
            type="button"
            onClick={openPreview}
            style={{ ...btnStyle, background: "#f1f3f5", color: "#495057", border: "1px solid #dee2e6" }}
          >
            👁 Vista previa
          </button>
          <button
            type="button"
            onClick={publish}
            disabled={status === "saving"}
            style={{ ...btnStyle, background: status === "saving" ? "#a0c4ff" : "#0070f3", color: "#fff" }}
          >
            {status === "saving" ? "Publicando..." : "Publicar en bucket"}
          </button>
        </div>
        {statusMsg && (
          <span style={{
            fontSize: 13,
            color: status === "error" ? "crimson" : status === "saved" ? "#0b5" : "#495057",
            width: "100%",
          }}>
            {statusMsg}
          </span>
        )}
      </div>

      {/* Panel de vista previa */}
      {showPreview && (
        <div style={{ borderTop: "2px solid #0070f3", paddingTop: 16 }}>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 12 }}>
            <strong style={{ fontSize: 14 }}>Vista previa — {meta.title || "Sin título"}</strong>
            <button
              type="button"
              onClick={() => setShowPreview(false)}
              style={{ ...btnStyle, background: "#f1f3f5", color: "#495057", border: "1px solid #dee2e6" }}
            >
              Cerrar
            </button>
          </div>
          {/* Meta resumen */}
          <div style={{
            background: "#f8f9fa",
            border: "1px solid #dee2e6",
            borderRadius: 6,
            padding: "8px 14px",
            marginBottom: 12,
            fontSize: 12,
            color: "#495057",
            display: "flex",
            gap: 16,
            flexWrap: "wrap",
          }}>
            <span>📂 {meta.category}</span>
            {meta.price && <span>💰 ${meta.price} {meta.currency}</span>}
            {meta.valid_from && <span>📅 Desde {meta.valid_from}</span>}
            {meta.valid_until && <span>⏳ Hasta {meta.valid_until}</span>}
            {meta.tags && <span>🏷️ {meta.tags}</span>}
          </div>
          <div
            className="preview-panel"
            dangerouslySetInnerHTML={{ __html: previewHtml }}
          />
        </div>
      )}
    </div>
  );
}

const inputStyle: React.CSSProperties = {
  padding: "7px 10px",
  border: "1px solid #dee2e6",
  borderRadius: 5,
  fontSize: 13,
  width: "100%",
  boxSizing: "border-box",
  fontFamily: "system-ui",
};

const labelStyle: React.CSSProperties = {
  fontSize: 12,
  fontWeight: 600,
  color: "#495057",
};

const btnStyle: React.CSSProperties = {
  padding: "7px 16px",
  borderRadius: 5,
  border: "none",
  cursor: "pointer",
  fontSize: 13,
  fontWeight: 500,
};
