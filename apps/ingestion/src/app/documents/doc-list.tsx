"use client";

import { useState } from "react";
import Link from "next/link";
import { PreviewModal } from "./preview-modal";
import type { DocumentEntry } from "@/lib/gcs";

interface Props {
  docs: DocumentEntry[];
  editSlug?: string;
  editCategory?: string;
}

function timeAgo(iso: string): string {
  if (!iso) return "—";
  const diff = Date.now() - new Date(iso).getTime();
  const mins  = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days  = Math.floor(diff / 86400000);
  if (mins  < 1)   return "ahora mismo";
  if (mins  < 60)  return `hace ${mins} min`;
  if (hours < 24)  return `hace ${hours} h`;
  return `hace ${days} d`;
}

export function DocList({ docs, editSlug, editCategory }: Props) {
  const [preview, setPreview] = useState<{ doc: DocumentEntry; html: string } | null>(null);
  const [loading, setLoading] = useState<string | null>(null); // slug del que está cargando

  async function openPreview(doc: DocumentEntry) {
    setLoading(doc.slug);
    try {
      // Carga el HTML publicado desde el bucket vía API
      const res = await fetch(
        `/api/doc-preview?category=${encodeURIComponent(doc.category)}&slug=${encodeURIComponent(doc.slug)}`,
      );
      if (!res.ok) throw new Error("no disponible");
      const { html } = await res.json() as { html: string };
      setPreview({ doc, html });
    } catch {
      alert("No se pudo cargar el documento del bucket.");
    } finally {
      setLoading(null);
    }
  }

  return (
    <>
      <div className="docs-list">
        {docs.length === 0 ? (
          <div className="docs-empty">
            <p>Sin documentos todavía.</p>
            <p>Crea el primero con el editor.</p>
          </div>
        ) : (
          docs.map((doc) => {
            const active = doc.slug === editSlug && doc.category === editCategory;
            const isLoading = loading === doc.slug;
            return (
              <div
                key={doc.gcsPath}
                className={`doc-item${active ? " doc-item-active" : ""}`}
              >
                <div className="doc-item-title">{doc.title || doc.slug}</div>
                <div className="doc-item-meta">
                  <span className="badge badge-editor">{doc.category}</span>
                  {doc.price ? <span className="doc-price">${doc.price}</span> : null}
                  {doc.valid_until ? <span className="doc-until">hasta {doc.valid_until}</span> : null}
                </div>
                <div className="doc-item-time">{timeAgo(doc.updated)}</div>
                <div className="doc-item-actions">
                  <Link
                    href={`/documents?edit=${doc.slug}&category=${doc.category}`}
                    className="doc-action-btn"
                  >
                    ✎ Editar
                  </Link>
                  <button
                    type="button"
                    className="doc-action-btn doc-action-preview"
                    onClick={() => openPreview(doc)}
                    disabled={isLoading}
                  >
                    {isLoading ? "…" : "👁 Ver"}
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {preview && (
        <PreviewModal
          title={preview.doc.title || preview.doc.slug}
          meta={{
            category:    preview.doc.category,
            price:       preview.doc.price,
            currency:    preview.doc.currency,
            valid_from:  preview.doc.valid_from,
            valid_until: preview.doc.valid_until,
            tags:        preview.doc.tags,
            author:      preview.doc.author,
            published_at: preview.doc.published_at,
          }}
          html={preview.html}
          onClose={() => setPreview(null)}
        />
      )}
    </>
  );
}
