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
import { useState, useCallback, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Toolbar } from "./toolbar";
import { PreviewModal } from "./preview-modal";
import { TEMPLATES, CATEGORIES, EMPTY_META, CUSTOM_CATEGORY_VALUE, type DocMeta } from "./templates";
import { publishDocument, loadDocument, checkIndexed } from "@/lib/actions/documents";
import { validateDocument, type FieldErrors } from "@/lib/validation/document-schema";
import { ConfirmDialog } from "./confirm-dialog";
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
    category: initialDoc?.category ?? EMPTY_META.category,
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
  const [errors, setErrors] = useState<FieldErrors>({});
  const [showPublishConfirm, setShowPublishConfirm] = useState(false);
  const dirtyRef = useRef(false); // hay cambios sin publicar
  const initialLoadDone = useRef(!initialDoc); // evita marcar "sucio" durante la carga inicial
  const draftKey = `ingesta:draft:${initialDoc ? `${initialDoc.category}/${initialDoc.slug}` : "new"}`;
  const [recoverable, setRecoverable] = useState<{ meta: DocMeta; html: string; at: string } | null>(null);

  // Actualiza un campo y limpia su error (feedback inmediato al corregir).
  function setField<K extends keyof DocMeta>(key: K, value: DocMeta[K]) {
    dirtyRef.current = true;
    setMeta((m) => ({ ...m, [key]: value }));
    setErrors((e) => {
      if (!e[key as string]) return e;
      const next = { ...e };
      delete next[key as string];
      return next;
    });
  }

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
      initialLoadDone.current = true;
    },
    onUpdate: () => { if (initialLoadDone.current) dirtyRef.current = true; },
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

  // ── Borrador local (autosave) + aviso de cambios sin guardar ──
  useEffect(() => {
    try {
      const raw = localStorage.getItem(draftKey);
      if (raw) setRecoverable(JSON.parse(raw) as { meta: DocMeta; html: string; at: string });
    } catch { /* ignore */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const id = setInterval(() => {
      if (!dirtyRef.current || !editor) return;
      try {
        localStorage.setItem(draftKey, JSON.stringify({ meta, html: editor.getHTML(), at: new Date().toISOString() }));
      } catch { /* ignore */ }
    }, 4000);
    return () => clearInterval(id);
  }, [editor, meta, draftKey]);

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (dirtyRef.current) { e.preventDefault(); e.returnValue = ""; }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);

  function recoverDraft() {
    if (!recoverable || !editor) return;
    setMeta(recoverable.meta);
    editor.commands.setContent(recoverable.html);
    dirtyRef.current = true;
    setRecoverable(null);
  }

  function discardDraft() {
    try { localStorage.removeItem(draftKey); } catch { /* ignore */ }
    setRecoverable(null);
  }

  // 1) Valida en cliente; si hay errores los muestra y enfoca el primero. Si todo OK, pide confirmación.
  function requestPublish() {
    if (!editor) return;
    const result = validateDocument({ ...meta, html: editor.getHTML() });
    if (!result.ok) {
      setErrors(result.fieldErrors);
      setStatus("idle");
      setStatusMsg("");
      focusFirstError(result.fieldErrors);
      return;
    }
    setErrors({});
    setShowPublishConfirm(true);
  }

  // 2) Confirmado: publica de verdad y arranca la espera de indexado.
  async function doPublish() {
    setShowPublishConfirm(false);
    if (!editor) return;
    setStatus("saving");
    setStatusMsg("Publicando en el bucket…");
    const res = await publishDocument({ ...meta, html: editor.getHTML() }, !initialDoc);
    if (!res.ok) {
      setStatus("error");
      setStatusMsg(res.error);
      if (res.fieldErrors) { setErrors(res.fieldErrors); focusFirstError(res.fieldErrors); }
      return;
    }
    dirtyRef.current = false;
    try { localStorage.removeItem(draftKey); } catch { /* ignore */ }
    setRecoverable(null);
    router.refresh();
    // Subido a GCS. Ahora esperamos a que Vertex lo indexe (async) para confirmar
    // "indexado", no solo "guardado". No hace falta re-publicar mientras tanto.
    setStatus("indexing");
    setStatusMsg("Subido. Indexando en el buscador… (no re-publiques)");
    const gen = ++pollGen.current;
    void waitForIndex(gen, meta.category, meta.slug, res.publishedAt);
  }

  // Enfoca el primer campo con error para que el usuario sepa dónde corregir.
  function focusFirstError(fe: FieldErrors) {
    const idByField: Record<string, string> = { title: "ed-title", slug: "ed-slug", category: "ed-cat", price: "ed-price", valid_until: "ed-to" };
    for (const f of ["title", "slug", "category", "price", "valid_until"]) {
      if (fe[f]?.length) { document.getElementById(idByField[f])?.focus(); return; }
    }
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
    setStatusMsg("Guardado. No se confirmó el indexado en ~4 min — puede seguir procesando o haber fallado; revísalo más tarde.");
  }

  const wordCount = editor?.storage.characterCount?.words() ?? 0;
  const charCount = editor?.storage.characterCount?.characters() ?? 0;
  const isCustomCategory = !CATEGORIES.some((c) => c.value === meta.category);

  return (
    <div>
      {recoverable && (
        <div className="alert alert-info draft-banner">
          <span>Hay un borrador sin publicar de este documento.</span>
          <span className="draft-banner-actions">
            <button type="button" className="btn btn-secondary btn-sm" onClick={recoverDraft}>Recuperar</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={discardDraft}>Descartar</button>
          </span>
        </div>
      )}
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
        <div className={`meta-field${errors.title ? " meta-field-error" : ""}`}>
          <label className="label" htmlFor="ed-title">Título *</label>
          <input id="ed-title" className={`input${errors.title ? " input-error" : ""}`} placeholder="Ej. Plan Hogar 100"
            value={meta.title} onChange={(e) => setField("title", e.target.value)} />
          {errors.title && <p className="field-error">{errors.title[0]}</p>}
        </div>
        <div className={`meta-field${errors.slug ? " meta-field-error" : ""}`}>
          <label className="label" htmlFor="ed-slug">Slug * (ID único)</label>
          <input id="ed-slug" className={`input${errors.slug ? " input-error" : ""}`} placeholder="plan-hogar-100"
            value={meta.slug} onChange={(e) => setField("slug", e.target.value.toLowerCase().replace(/\s+/g, "-"))} />
          {errors.slug && <p className="field-error">{errors.slug[0]}</p>}
        </div>
        <div className={`meta-field${errors.category ? " meta-field-error" : ""}`}>
          <label className="label" htmlFor="ed-cat">Categoría *</label>
          <select id="ed-cat" className={`select${errors.category ? " select-error" : ""}`}
            value={isCustomCategory ? CUSTOM_CATEGORY_VALUE : meta.category}
            onChange={(e) => setField("category", e.target.value === CUSTOM_CATEGORY_VALUE ? "" : e.target.value)}>
            {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            <option value={CUSTOM_CATEGORY_VALUE}>+ Categoría personalizada…</option>
          </select>
          {isCustomCategory && (
            <input className={`input mt-2${errors.category ? " input-error" : ""}`} placeholder="mi-categoria"
              aria-label="Nombre de la categoría personalizada"
              value={meta.category} onChange={(e) => setField("category", e.target.value.toLowerCase().replace(/\s+/g, "-"))} />
          )}
          {errors.category && <p className="field-error">{errors.category[0]}</p>}
        </div>
        <div className="meta-field">
          <label className="label" htmlFor="ed-prod">Producto / Línea</label>
          <input id="ed-prod" className="input" placeholder="Ej. internet, software, consultoría" value={meta.product}
            onChange={(e) => setField("product", e.target.value)} />
        </div>
        <div className={`meta-field${errors.price ? " meta-field-error" : ""}`}>
          <label className="label" htmlFor="ed-price">Precio</label>
          <div className="meta-field-row">
            <input id="ed-price" className={`input${errors.price ? " input-error" : ""}`} type="number" placeholder="35.00"
              value={meta.price} onChange={(e) => setField("price", e.target.value)} />
            <select
              className="select select-currency"
              title="Moneda"
              aria-label="Moneda"
              value={meta.currency}
              onChange={(e) => setField("currency", e.target.value)}
            >
              <option value="USD">USD</option>
            </select>
          </div>
          {errors.price && <p className="field-error">{errors.price[0]}</p>}
        </div>
        <div className="meta-field">
          <label className="label" htmlFor="ed-tags">Etiquetas (separadas por coma)</label>
          <input id="ed-tags" className="input" placeholder="hogar, premium, 2026" value={meta.tags}
            onChange={(e) => setField("tags", e.target.value)} />
        </div>
        <div className="meta-field">
          <label className="label" htmlFor="ed-from">Válido desde</label>
          <input id="ed-from" className="input" type="date" value={meta.valid_from}
            onChange={(e) => setField("valid_from", e.target.value)} />
        </div>
        <div className={`meta-field${errors.valid_until ? " meta-field-error" : ""}`}>
          <label className="label" htmlFor="ed-to">Válido hasta</label>
          <input id="ed-to" className={`input${errors.valid_until ? " input-error" : ""}`} type="date" value={meta.valid_until}
            onChange={(e) => setField("valid_until", e.target.value)} />
          {errors.valid_until && <p className="field-error">{errors.valid_until[0]}</p>}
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
            disabled={status === "saving" || status === "indexing"} onClick={requestPublish}>
            {status === "saving" ? "Publicando…" : "Publicar e indexar"}
          </button>
        </div>
        {statusMsg && (
          <span
            className="state-pill"
            data-state={
              status === "saving" ? "guardando" :
              status === "indexing" ? "indexando" :
              status === "indexed" ? "indexado" :
              status === "saved" ? "guardado" :
              status === "error" ? "error" : "idle"
            }
            role="status"
            aria-live="polite"
          >
            <span className="state-dot" />
            <span className="state-label">{statusMsg}</span>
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

      <ConfirmDialog
        open={showPublishConfirm}
        title="¿Publicar e indexar este documento?"
        message={`Se publicará “${meta.title || meta.slug || "el documento"}” y se enviará al buscador del chatbot. Podrás editarlo o eliminarlo después.`}
        confirmLabel="Publicar"
        cancelLabel="Cancelar"
        onConfirm={doPublish}
        onCancel={() => setShowPublishConfirm(false)}
      />
    </div>
  );
}
