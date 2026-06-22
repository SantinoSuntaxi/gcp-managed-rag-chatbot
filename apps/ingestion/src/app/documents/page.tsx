import Link from "next/link";
import { listDocuments, getDocumentHtml } from "@/lib/gcs";
import { listIndexedDocIds, documentIdFor } from "@/lib/datastore";
import { stripFicha } from "@/lib/ficha";
import { sanitizeEditorHtml } from "@/lib/markdown";
import { DocumentEditor } from "./document-editor";
import { DocumentPreview } from "./document-preview";
import { DocList } from "./doc-list";
import "./docs-page.css";

export const dynamic = "force-dynamic";

export default async function DocumentsPage({
  searchParams,
}: {
  searchParams: Promise<{ edit?: string; preview?: string; category?: string }>;
}) {
  const params = await searchParams;
  const [docs, indexedIds] = await Promise.all([
    listDocuments().catch(() => []),
    listIndexedDocIds().catch(() => null),
  ]);
  const docsWithIndex = docs.map((d) => ({
    ...d,
    indexed: indexedIds === null ? null : indexedIds.has(documentIdFor(d.category, d.slug)),
  }));

  const editingDoc = docs.find((d) => d.slug === params.edit && d.category === params.category) ?? null;
  const previewDoc = params.preview
    ? docs.find((d) => d.slug === params.preview && d.category === params.category) ?? null
    : null;

  let previewHtml = "";
  if (previewDoc) {
    const html = await getDocumentHtml(previewDoc.category, previewDoc.slug);
    // Defensa en profundidad (XSS-1): se sanea también al renderizar, por si el documento
    // se guardó antes de la sanitización server-side en publishDocument.
    previewHtml = html ? sanitizeEditorHtml(stripFicha(html)) : "";
  }

  return (
    <>
      <main className="docs-layout">
        {/* ── Sidebar izquierdo ── */}
        <aside className="docs-sidebar">
          <div className="docs-sidebar-header">
            <span className="docs-sidebar-title">Documentos</span>
            <span className="badge badge-editor">{docs.length}</span>
          </div>

          <div className="docs-sidebar-new">
            <Link href="/documents" className="btn btn-primary btn-sm btn-new-doc">
              + Nuevo documento
            </Link>
            <Link href="/documents/bulk" className="btn btn-secondary btn-sm btn-new-doc mt-2">
              ⬆ Carga masiva (MD)
            </Link>
            <Link href="/documents/health" className="btn btn-ghost btn-sm btn-new-doc mt-2">
              🩺 Salud del contenido
            </Link>
          </div>

          <DocList
            docs={docsWithIndex}
            editSlug={params.edit}
            editCategory={params.category}
          />
        </aside>

        {/* ── Panel principal (editor / nuevo) ── */}
        <section className="docs-main">
          <div className="docs-main-header">
            {editingDoc ? (
              <>
                <div>
                  <h1 className="docs-main-title">Editando documento</h1>
                  <p className="docs-main-sub">{editingDoc.title}</p>
                </div>
                <Link href="/documents" className="btn btn-secondary btn-sm">✕ Cancelar</Link>
              </>
            ) : (
              <div>
                <h1 className="docs-main-title">Nuevo documento</h1>
                <p className="docs-main-sub">Elige una plantilla y completa el contenido</p>
              </div>
            )}
          </div>

          <div className="docs-main-body">
            {/* La vista previa se muestra en un overlay a pantalla completa (abajo),
                así que aquí no montamos el editor mientras se previsualiza. */}
            {previewDoc ? null : (
              <DocumentEditor key={editingDoc?.slug ?? "new"} initialDoc={editingDoc} />
            )}
          </div>
        </section>
      </main>

      {/* ── Vista previa a PANTALLA COMPLETA (centrada, cubre todo el contenido) ── */}
      {previewDoc && (
        <div className="doc-preview-overlay" role="dialog" aria-modal="true" aria-label="Vista previa del documento">
          <div className="doc-preview-overlay-header">
            <div className="doc-preview-overlay-titles">
              <h1 className="docs-main-title">{previewDoc.title || previewDoc.slug}</h1>
              <p className="docs-main-sub">Vista previa</p>
            </div>
            <div className="docs-main-actions">
              <Link
                href={`/documents?edit=${previewDoc.slug}&category=${previewDoc.category}`}
                className="btn btn-primary btn-sm"
              >
                ✎ Editar
              </Link>
              <Link href="/documents" className="btn btn-secondary btn-sm">✕ Cerrar</Link>
            </div>
          </div>
          <div className="doc-preview-overlay-body">
            <DocumentPreview doc={previewDoc} html={previewHtml} />
          </div>
        </div>
      )}
    </>
  );
}
