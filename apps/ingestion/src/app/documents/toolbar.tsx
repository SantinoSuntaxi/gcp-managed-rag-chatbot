"use client";

import type { Editor } from "@tiptap/react";
import { useRef } from "react";

interface Props {
  editor: Editor;
  onImageUpload: (file: File) => Promise<void>;
}

export function Toolbar({ editor, onImageUpload }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);

  function btn(label: string, action: () => void, active?: boolean, title?: string) {
    return (
      <button
        key={label + (title ?? "")}
        type="button"
        className={`toolbar-btn${active ? " is-active" : ""}`}
        title={title ?? label}
        onMouseDown={(e) => { e.preventDefault(); action(); }}
      >
        {label}
      </button>
    );
  }

  return (
    <div className="toolbar">
      {btn("H1", () => editor.chain().focus().toggleHeading({ level: 1 }).run(), editor.isActive("heading", { level: 1 }), "Encabezado 1")}
      {btn("H2", () => editor.chain().focus().toggleHeading({ level: 2 }).run(), editor.isActive("heading", { level: 2 }), "Encabezado 2")}
      {btn("H3", () => editor.chain().focus().toggleHeading({ level: 3 }).run(), editor.isActive("heading", { level: 3 }), "Encabezado 3")}
      <span className="toolbar-sep" />

      {btn("B", () => editor.chain().focus().toggleBold().run(), editor.isActive("bold"), "Negrita")}
      {btn("I", () => editor.chain().focus().toggleItalic().run(), editor.isActive("italic"), "Cursiva")}
      {btn("U", () => editor.chain().focus().toggleUnderline().run(), editor.isActive("underline"), "Subrayado")}
      {btn("S̶", () => editor.chain().focus().toggleStrike().run(), editor.isActive("strike"), "Tachado")}
      <span className="toolbar-sep" />

      {btn("• Lista", () => editor.chain().focus().toggleBulletList().run(), editor.isActive("bulletList"), "Lista con viñetas")}
      {btn("1. Lista", () => editor.chain().focus().toggleOrderedList().run(), editor.isActive("orderedList"), "Lista numerada")}
      <span className="toolbar-sep" />

      {btn("❝", () => editor.chain().focus().toggleBlockquote().run(), editor.isActive("blockquote"), "Cita / Nota importante")}
      {btn("</>", () => editor.chain().focus().toggleCodeBlock().run(), editor.isActive("codeBlock"), "Bloque de código")}
      {btn("—", () => editor.chain().focus().setHorizontalRule().run(), false, "Línea separadora")}
      <span className="toolbar-sep" />

      {btn(
        "🔗",
        () => {
          if (editor.isActive("link")) {
            editor.chain().focus().unsetLink().run();
          } else {
            const url = window.prompt("URL del enlace:");
            if (url) editor.chain().focus().setLink({ href: url, target: "_blank" }).run();
          }
        },
        editor.isActive("link"),
        "Insertar / quitar enlace",
      )}

      <button
        type="button"
        className="toolbar-btn"
        title="Insertar imagen"
        onMouseDown={(e) => { e.preventDefault(); fileRef.current?.click(); }}
      >
        🖼️
      </button>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        aria-label="Seleccionar imagen para insertar"
        className="input-hidden"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (file) await onImageUpload(file);
          e.target.value = "";
        }}
      />
      <span className="toolbar-sep" />

      {btn("⊞ Tabla", () => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(), false, "Insertar tabla")}
      {editor.isActive("table") && (
        <>
          {btn("+col", () => editor.chain().focus().addColumnAfter().run(), false, "Agregar columna")}
          {btn("+fila", () => editor.chain().focus().addRowAfter().run(), false, "Agregar fila")}
          {btn("✕col", () => editor.chain().focus().deleteColumn().run(), false, "Eliminar columna")}
          {btn("✕fila", () => editor.chain().focus().deleteRow().run(), false, "Eliminar fila")}
        </>
      )}
      <span className="toolbar-sep" />

      {btn("↩", () => editor.chain().focus().undo().run(), false, "Deshacer")}
      {btn("↪", () => editor.chain().focus().redo().run(), false, "Rehacer")}
    </div>
  );
}
