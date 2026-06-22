import Link from "next/link";
import { listDocuments } from "@/lib/gcs";
import { listIndexedDocIds, documentIdFor } from "@/lib/datastore";
import { DocumentEditor } from "./document-editor";
import { DocList } from "./doc-list";
import "./docs-page.css";

export const dynamic = "force-dynamic";

export default async function DocumentsPage({
  searchParams,
}: {
  searchParams: Promise<{ edit?: string; category?: string }>;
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
          <Link href="/documents/bulk" className="btn btn-secondary btn-sm btn-new-doc mt-2">
            ⬆ Carga masiva (MD)
          </Link>
          <Link href="/documents/health" className="btn btn-ghost btn-sm btn-new-doc mt-2">
            🩺 Salud del contenido
          </Link>
        </div>

        {/* Lista con botones Editar + Ver (componente cliente para el modal) */}
        <DocList
          docs={docsWithIndex}
          editSlug={params.edit}
          editCategory={params.category}
        />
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
