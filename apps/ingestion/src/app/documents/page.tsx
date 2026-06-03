import Link from "next/link";
import { listDocuments } from "@/lib/gcs";
import { DocumentEditor } from "./document-editor";
import "./docs-page.css";

export const dynamic = "force-dynamic";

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

export default async function DocumentsPage({
  searchParams,
}: {
  searchParams: Promise<{ edit?: string; category?: string }>;
}) {
  // Next.js 15: searchParams es Promise
  const params = await searchParams;
  const docs = await listDocuments().catch(() => []);
  const editingDoc = docs.find(
    (d) => d.slug === params.edit && d.category === params.category,
  ) ?? null;

  return (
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
        </div>

        <div className="docs-list">
          {docs.length === 0 ? (
            <div className="docs-empty">
              <p>Sin documentos todavía.</p>
              <p>Crea el primero con el editor.</p>
            </div>
          ) : (
            docs.map((doc) => {
              const active = doc.slug === params.edit && doc.category === params.category;
              return (
                <Link
                  key={doc.gcsPath}
                  href={`/documents?edit=${doc.slug}&category=${doc.category}`}
                  className={`doc-item${active ? " doc-item-active" : ""}`}
                >
                  <div className="doc-item-title">{doc.title || doc.slug}</div>
                  <div className="doc-item-meta">
                    <span className="badge badge-editor">{doc.category}</span>
                    {doc.price ? <span className="doc-price">${doc.price}</span> : null}
                    {doc.valid_until ? <span className="doc-until">hasta {doc.valid_until}</span> : null}
                  </div>
                  <div className="doc-item-time">{timeAgo(doc.updated)}</div>
                </Link>
              );
            })
          )}
        </div>
      </aside>

      {/* ── Panel principal ── */}
      <section className="docs-main">
        <div className="docs-main-header">
          {editingDoc ? (
            <>
              <div>
                <h1 className="docs-main-title">Editando documento</h1>
                <p className="docs-main-sub">{editingDoc.title}</p>
              </div>
              <Link href="/documents" className="btn btn-secondary btn-sm">
                ✕ Cancelar
              </Link>
            </>
          ) : (
            <div>
              <h1 className="docs-main-title">Nuevo documento</h1>
              <p className="docs-main-sub">Elige una plantilla y completa el contenido</p>
            </div>
          )}
        </div>

        <div className="docs-main-body">
          <DocumentEditor key={editingDoc?.slug ?? "new"} initialDoc={editingDoc} />
        </div>
      </section>
    </main>
  );
}
