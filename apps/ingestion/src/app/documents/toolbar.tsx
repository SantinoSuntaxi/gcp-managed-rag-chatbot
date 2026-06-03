"use client";

import type { Editor } from "@tiptap/react";
import { useRef } from "react";

interface Props {
  editor: Editor;
  onImageUpload: (file: File) => Promise<void>;
}

export function Toolbar({ editor, onImageUpload }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);

  const btn = (
    label: string,
    action: () => void,
    active?: boolean,
    title?: string,
  ) => (
    <button
      key={label}
      onMouseDown={(e) => { e.preventDefault(); action(); }}
      className={`toolbar-btn${active ? " is-active" : ""}`}
      title={title ?? label}
      type="button"
    >
      {label}
    </button>
  );

  const sep = <span className="toolbar-sep" />;

  return (
    <div className="toolbar">
      {/* Headings */}
      {btn("H1", () => editor.chain().focus().toggleHeading({ level: 1 }).run(), editor.isActive("heading", { level: 1 }), "Encabezado 1")}
      {btn("H2", () => editor.chain().focus().toggleHeading({ level: 2 }).run(), editor.isActive("heading", { level: 2 }), "Encabezado 2")}
      {btn("H3", () => editor.chain().focus().toggleHeading({ level: 3 }).run(), editor.isActive("heading", { level: 3 }), "Encabezado 3")}
      {sep}

      {/* Formato de texto */}
      {btn("B", () => editor.chain().focus().toggleBold().run(), editor.isActive("bold"), "Negrita")}
      {btn("I", () => editor.chain().focus().toggleItalic().run(), editor.isActive("italic"), "Cursiva")}
      {btn("U", () => editor.chain().focus().toggleUnderline().run(), editor.isActive("underline"), "Subrayado")}
      {btn("S̶", () => editor.chain().focus().toggleStrike().run(), editor.isActive("strike"), "Tachado")}
      {sep}

      {/* Listas */}
      {btn("• Lista", () => editor.chain().focus().toggleBulletList().run(), editor.isActive("bulletList"), "Lista con viñetas")}
      {btn("1. Lista", () => editor.chain().focus().toggleOrderedList().run(), editor.isActive("orderedList"), "Lista numerada")}
      {sep}

      {/* Bloques */}
      {btn("❝", () => editor.chain().focus().toggleBlockquote().run(), editor.isActive("blockquote"), "Cita / Nota importante")}
      {btn("</>", () => editor.chain().focus().toggleCodeBlock().run(), editor.isActive("codeBlock"), "Bloque de código")}
      {btn("—", () => editor.chain().focus().setHorizontalRule().run(), false, "Línea separadora")}
      {sep}

      {/* Link */}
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
        "Insertar/quitar enlace",
      )}

      {/* Imagen */}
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
        style={{ display: "none" }}
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (file) await onImageUpload(file);
          e.target.value = "";
        }}
      />
      {sep}

      {/* Tabla */}
      {btn(
        "⊞ Tabla",
        () => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
        false,
        "Insertar tabla",
      )}
      {editor.isActive("table") && (
        <>
          {btn("+ col", () => editor.chain().focus().addColumnAfter().run(), false, "Agregar columna")}
          {btn("+ fila", () => editor.chain().focus().addRowAfter().run(), false, "Agregar fila")}
          {btn("✕ col", () => editor.chain().focus().deleteColumn().run(), false, "Eliminar columna")}
          {btn("✕ fila", () => editor.chain().focus().deleteRow().run(), false, "Eliminar fila")}
        </>
      )}
      {sep}

      {/* Deshacer / Rehacer */}
      {btn("↩", () => editor.chain().focus().undo().run(), false, "Deshacer")}
      {btn("↪", () => editor.chain().focus().redo().run(), false, "Rehacer")}
    </div>
  );
}
