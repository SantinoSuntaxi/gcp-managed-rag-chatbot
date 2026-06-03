"use client";

import { useEffect } from "react";
import "./preview-modal.css";

interface Props {
  title: string;
  meta?: {
    category?: string;
    price?: string | number;
    currency?: string;
    valid_from?: string;
    valid_until?: string;
    tags?: string | string[];
    author?: string;
    published_at?: string;
  };
  html: string;
  onClose: () => void;
}

export function PreviewModal({ title, meta, html, onClose }: Props) {
  // Cerrar con Escape
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const tags = Array.isArray(meta?.tags)
    ? meta.tags.join(", ")
    : meta?.tags ?? "";

  return (
    <div className="pm-overlay" role="dialog" aria-modal="true" aria-label="Vista previa del documento">
      {/* Clic en el fondo cierra el modal */}
      <div className="pm-backdrop" onClick={onClose} />

      <div className="pm-panel">
        {/* Header */}
        <div className="pm-header">
          <div className="pm-header-left">
            <span className="pm-icon">👁</span>
            <div>
              <h2 className="pm-title">{title || "Vista previa"}</h2>
              <p className="pm-subtitle">Así se verá el contenido indexado por el chatbot</p>
            </div>
          </div>
          <button type="button" className="pm-close" onClick={onClose} aria-label="Cerrar vista previa">
            ✕
          </button>
        </div>

        {/* Metadata */}
        {meta && (
          <div className="pm-meta">
            {meta.category && (
              <span className="pm-meta-chip">📂 {meta.category}</span>
            )}
            {meta.price && (
              <span className="pm-meta-chip pm-meta-price">
                💰 ${meta.price} {meta.currency ?? "USD"}
              </span>
            )}
            {meta.valid_from && (
              <span className="pm-meta-chip">📅 Desde {meta.valid_from}</span>
            )}
            {meta.valid_until && (
              <span className="pm-meta-chip pm-meta-until">⏳ Hasta {meta.valid_until}</span>
            )}
            {tags && (
              <span className="pm-meta-chip">🏷️ {tags}</span>
            )}
            {meta.author && (
              <span className="pm-meta-chip pm-meta-author">✏️ {meta.author}</span>
            )}
          </div>
        )}

        {/* Contenido renderizado */}
        <div className="pm-body">
          <div
            className="pm-content"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        </div>
      </div>
    </div>
  );
}
