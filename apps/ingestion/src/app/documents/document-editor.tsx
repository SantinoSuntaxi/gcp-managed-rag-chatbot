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
import { useState, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { Toolbar } from "./toolbar";
import { PreviewModal } from "./preview-modal";
import { TEMPLATES, CATEGORIES, EMPTY_META, type DocMeta } from "./templates";
import { publishDocument, loadDocument, checkIndexed } from "@/lib/actions/documents";
import type { DocumentEntry } from "@/lib/gcs";

interface Props {
  initialDoc?: DocumentEntry | null;
}

type Status = "idle" | "loading" | "saving" | "saved" | "indexing" | "indexed" | "error";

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
  const [selectedTemplate, setSelectedTemplate] = useState("libre");

  // Ref para que editorProps pueda llamar a handleImageUpload sin dependencia circular.
  const uploadRef = useRef<((f: File) => Promise<void>) | null>(null);
  // Generación de polling: si se vuelve a publicar, cancela el poll anterior.
  const pollGen = useRef(0);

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
    content: initialDoc ? "<p>Cargando…</p>" : TEMPLATES.libre.html,
    immediatelyRender: false,
    onCreate: async ({ editor: e }) => {
      if (initialDoc) {
        const res = await loadDocument(initialDoc.category, initialDoc.slug);
        if (res.ok) e.commands.setContent(res.html);
      }
    },
    editorProps: {
      // Pegar imagen con Ctrl+V / Cmd+V
      handlePaste(_view, event) {
        const items = [...(event.clipboardData?.items ?? [])];
        const imgItem = items.find((i) => i.type.startsWith("image/"));
        if (!imgItem) return false;
        const file = imgItem.getAsFile();
        if (file) { event.preventDefault(); void uploadRef.current?.(file); return true; }
        return false;
      },
      // Arrastrar y soltar imagen al editor
      handleDrop(_view, event, _slice, moved) {
        if (moved) return false;
        const files = [...(event.dataTransfer?.files ?? [])];
        const img = files.find((f) => f.type.startsWith("image/"));
        if (!img) return false;
        event.preventDefault();
        void uploadRef.current?.(img);
        return true;
      },
    },
  });

  function applyTemplate(key: string) {
    const tpl = TEMPLATES[key];
    if (!tpl || !editor) return;
    editor.commands.setContent(tpl.html);
    setSelectedTemplate(key);
    setMeta((m) => ({ ...m, category: tpl.defaultMeta.category ?? m.category }));
  }

  const handleImageUpload = useCallback(async (file: File) => {
    if (!editor) return;
    setStatus("loading");
    setStatusMsg("Subiendo imagen…");
    const form = new FormData();
    form.append("file", file);
    const res = await fetch("/api/upload-image", { method: "POST", body: form });
    if (!res.ok) { setStatus("error"); setStatusMsg("Error al subir imagen"); return; }
    const { url } = await res.json() as { url: string };
    editor.chain().focus().setImage({ src: url, alt: file.name }).run();
    setStatus("idle");
    setStatusMsg("");
  }, [editor]);

  // Mantener el ref actualizado con la función más reciente.
  uploadRef.current = handleImageUpload;

  async function publish() {
    if (!editor) return;
    if (!meta.slug || !meta.title) {
      setStatus("error");
      setStatusMsg("El slug y el título son obligatorios");
      return;
    }
    setStatus("saving");
    setStatusMsg("Publicando en el bucket…");
    const res = await publishDocument({ ...meta, html: editor.getHTML() });
    if (!res.ok) {
      setStatus("error");
      setStatusMsg(`Error: ${res.error}`);
      return;
    }
    router.refresh();
    // Subido a GCS. Ahora esperamos a que Vertex lo indexe (async) para confirmar
    // "indexado", no solo "guardado". No hace falta re-publicar mientras tanto.
    setStatus("indexing");
    setStatusMsg("✓ Subido. Indexando en el buscador… (no re-publiques)");
    const gen = ++pollGen.current;
    void waitForIndex(gen, meta.category, meta.slug, res.publishedAt);
  }

  // Consulta el Data Store hasta que ESTA versión publicada quede indexada (o se agote el tiempo).
  async function waitForIndex(gen: number, category: string, slug: string, publishedAt: string) {
    for (let i = 0; i < 40; i++) {
      const r = await checkIndexed(category, slug, publishedAt);
      if (pollGen.current !== gen) return; // se volvió a publicar: cancelar este poll
      if (r.ok && r.indexed === null) {
        // Sin Vertex configurado (entorno local): no hay indexación que esperar.
        setStatus("saved");
        setStatusMsg("✓ Guardado en el bucket.");
        return;
      }
      if (r.ok && r.indexed) {
        setStatus("indexed");
        setStatusMsg("✅ Indexado — el bot ya puede responder sobre este documento.");
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 6000));
      if (pollGen.current !== gen) return;
    }
    setStatus("saved");
    setStatusMsg("✓ Subido. La indexación está tardando; el bot lo verá en breve (no re-publiques).");
  }

  const wordCount = editor?.storage.characterCount?.words() ?? 0;
  const charCount = editor?.storage.characterCount?.characters() ?? 0;

  return (
    <div>
      {/* Plantillas */}
      <div className="editor-template-section">
        <p className="label editor-template-label">Plantilla de contenido</p>
        <div className="template-chips">
          {Object.entries(TEMPLATES).map(([key, tpl]) => (
            <button
              key={key}
              type="button"
              className={`template-chip${selectedTemplate === key ? " active" : ""}`}
              onClick={() => applyTemplate(key)}
            >
              {tpl.label}
            </button>
          ))}
        </div>
      </div>

      {/* Metadata */}
      <div className="meta-grid editor-meta-section">
        <div className="meta-field">
          <label className="label" htmlFor="ed-title">Título *</label>
          <input id="ed-title" className="input" placeholder="Plan Fibra 100 Mbps" value={meta.title}
            onChange={(e) => setMeta({ ...meta, title: e.target.value })} />
        </div>
        <div className="meta-field">
          <label className="label" htmlFor="ed-slug">Slug * (ID único)</label>
          <input id="ed-slug" className="input" placeholder="fibra-100-julio-2026" value={meta.slug}
            onChange={(e) => setMeta({ ...meta, slug: e.target.value.toLowerCase().replace(/\s+/g, "-") })} />
        </div>
        <div className="meta-field">
          <label className="label" htmlFor="ed-cat">Categoría *</label>
          <select id="ed-cat" className="select" value={meta.category}
            onChange={(e) => setMeta({ ...meta, category: e.target.value })}>
            {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
        </div>
        <div className="meta-field">
          <label className="label" htmlFor="ed-prod">Producto</label>
          <input id="ed-prod" className="input" placeholder="internet / tv / telefonía" value={meta.product}
            onChange={(e) => setMeta({ ...meta, product: e.target.value })} />
        </div>
        <div className="meta-field">
          <label className="label" htmlFor="ed-price">Precio</label>
          <div className="meta-field-row">
            <input id="ed-price" className="input" type="number" placeholder="35.00" value={meta.price}
              onChange={(e) => setMeta({ ...meta, price: e.target.value })} />
            <select
              className="select select-currency"
              title="Moneda"
              aria-label="Moneda"
              value={meta.currency}
              onChange={(e) => setMeta({ ...meta, currency: e.target.value })}
            >
              <option value="USD">USD</option>
            </select>
          </div>
        </div>
        <div className="meta-field">
          <label className="label" htmlFor="ed-tags">Tags (separados por coma)</label>
          <input id="ed-tags" className="input" placeholder="fibra, hogar, 100mbps" value={meta.tags}
            onChange={(e) => setMeta({ ...meta, tags: e.target.value })} />
        </div>
        <div className="meta-field">
          <label className="label" htmlFor="ed-from">Válido desde</label>
          <input id="ed-from" className="input" type="date" value={meta.valid_from}
            onChange={(e) => setMeta({ ...meta, valid_from: e.target.value })} />
        </div>
        <div className="meta-field">
          <label className="label" htmlFor="ed-to">Válido hasta</label>
          <input id="ed-to" className="input" type="date" value={meta.valid_until}
            onChange={(e) => setMeta({ ...meta, valid_until: e.target.value })} />
        </div>
      </div>

      {/* Editor */}
      {editor && <Toolbar editor={editor} onImageUpload={handleImageUpload} />}
      <div className="editor-wrap">
        <EditorContent editor={editor} className="editor-area" />
      </div>

      {/* Footer */}
      <div className="editor-footer editor-footer-wrap">
        <span className="editor-word-count">
          {wordCount} palabras · {charCount} caracteres
        </span>
        <div className="editor-actions">
          <button type="button" className="btn btn-secondary btn-sm"
            onClick={() => setShowPreview(true)}>
            👁 Vista previa
          </button>
          <button type="button" className="btn btn-primary"
            disabled={status === "saving"} onClick={publish}>
            {status === "saving" ? "Publicando…" : "Publicar en bucket"}
          </button>
        </div>
        {statusMsg && (
          <span className={`editor-status editor-status-${status === "saved" || status === "indexed" ? "saved" : status === "error" ? "error" : "saving"}`}>
            {statusMsg}
          </span>
        )}
      </div>

      {/* Modal de vista previa — muestra el borrador actual del editor */}
      {showPreview && editor && (
        <PreviewModal
          title={meta.title || "Sin título"}
          meta={{
            category:    meta.category,
            price:       meta.price,
            currency:    meta.currency,
            valid_from:  meta.valid_from,
            valid_until: meta.valid_until,
            tags:        meta.tags,
          }}
          html={editor.getHTML()}
          onClose={() => setShowPreview(false)}
        />
      )}
    </div>
  );
}
