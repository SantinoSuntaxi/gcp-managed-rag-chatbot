import type { DocumentEntry } from "@/lib/gcs";

// Vista previa de SOLO LECTURA en el panel principal (full-width, como el editor).
// El HTML llega ya sin la ficha auto (se quita en page.tsx) y sin scripts (TipTap/sanitize).
export function DocumentPreview({ doc, html }: { doc: DocumentEntry; html: string }) {
  const vig =
    doc.valid_from || doc.valid_until ? `${doc.valid_from || "—"} → ${doc.valid_until || "—"}` : null;

  return (
    <article className="doc-preview">
      <div className="doc-preview-meta">
        <span className="badge badge-editor">{doc.category}</span>
        {doc.product ? <span className="badge badge--neutral">{doc.product}</span> : null}
        {doc.price ? <span className="badge badge--success">${doc.price} {doc.currency ?? "USD"}</span> : null}
        {vig ? <span className="badge badge--neutral">Vigencia: {vig}</span> : null}
        {doc.tags?.map((t) => <span key={t} className="badge badge--accent">{t}</span>)}
      </div>
      {html ? (
        <div className="doc-preview-body" dangerouslySetInnerHTML={{ __html: html }} />
      ) : (
        <p className="hint">No se pudo cargar el contenido del documento.</p>
      )}
    </article>
  );
}
